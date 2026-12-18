import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { markCourtManualStarted } from '@/lib/sessionScheduler';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { getSessionWindowBounds } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const court = String(body?.court || '').trim();

    if (!court) {
      return NextResponse.json(
        { status: 'error', ok: false, error: 'MISSING_COURT', message: 'กรุณาระบุชื่อคอร์ท' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    const now = new Date();
    const nowIso = now.toISOString();

    const [{ data, error }, cfgRes] = await Promise.all([
      s
        .from('active_courts')
        .update({ start_time: nowIso })
        .eq('court', court)
        .select('court, start_time'),
      s
        .from('system_config')
        .select('key, value')
        .in('key', ['PlayStartTime', 'PlayEndTime']),
    ]);

    if (error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: error.message, message: error.message },
        { status: 500 }
      );
    }

    if (!data || data.length === 0) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'COURT_NOT_FOUND',
          message: 'ไม่พบคอร์ทที่กำลังเล่นอยู่',
        },
        { status: 404 }
      );
    }

    // Record manual start override so scheduled start normalization does not push it back
    const cfgMap = new Map<string, string>();
    for (const row of cfgRes.data || []) {
      cfgMap.set(String(row.key), String(row.value ?? ''));
    }
    const bounds = getSessionWindowBounds(
      cfgMap.get('PlayStartTime') || '20:00',
      cfgMap.get('PlayEndTime') || '22:30',
      now
    );
    await markCourtManualStarted(court, bounds.sessionDate).catch(() => null);

    invalidateStateCache();
    return NextResponse.json({
      status: 'success',
      ok: true,
      court: data[0].court,
      startTime: data[0].start_time,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Start game failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
