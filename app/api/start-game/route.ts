import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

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
    const { data, error } = await s
      .from('active_courts')
      .update({ start_time: new Date().toISOString() })
      .eq('court', court)
      .select('court, start_time');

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
