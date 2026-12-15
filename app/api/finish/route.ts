import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { runServerAutoMatch } from '@/lib/autoMatch';
import { invalidateStateCache, resolveNextWarmupPlayers } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { sendWarmupNotifications } from '@/lib/webpush';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RpcFinishMatchResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  court?: string;
  duration?: number;
  finished_players?: Array<{
    id: string;
    name: string;
    skill?: number;
    type?: string;
    play_count?: number;
  }>;
  next_waiting?: Array<{ id: string; name: string }>;
};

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
    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_finish_match', {
      p_court: court,
    });

    if (rpcErr) {
      return NextResponse.json(
        { status: 'error', ok: false, error: rpcErr.message, message: rpcErr.message },
        { status: 500 }
      );
    }

    const rpcRes = (rpcRaw || {}) as RpcFinishMatchResult;
    if (!rpcRes.ok) {
      const statusCode = rpcRes.error === 'COURT_NOT_FOUND' ? 404 : 409;
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: rpcRes.error || 'FINISH_FAILED',
          message: rpcRes.message || 'ไม่พบคอร์ทที่กำลังเล่นอยู่ (อาจจบแมตช์ไปแล้ว)',
        },
        { status: statusCode }
      );
    }

    invalidateStateCache();

    let autoMatched = 0;
    const { data: autoConf } = await s
      .from('system_config')
      .select('value')
      .eq('key', 'AutoMatch')
      .maybeSingle();

    if (autoConf?.value === 'true') {
      try {
        const autoRes = await runServerAutoMatch();
        autoMatched = autoRes.matchesStarted;
      } catch (err) {
        console.error('[/api/finish] runServerAutoMatch error:', err);
      }
    }

    // If auto-match did not trigger a new match (which already pushes start + warm-up),
    // notify the actual next 4 players from previewQueue[0] (fallback to rpcRes.next_waiting).
    if (autoMatched === 0) {
      const rpcNextWaiting = (rpcRes.next_waiting || []).map((p) => ({
        id: String(p.id),
        name: String(p.name),
      }));
      const nextWaiting = await resolveNextWarmupPlayers(rpcNextWaiting);
      if (nextWaiting.length > 0) {
        try {
          await sendWarmupNotifications(nextWaiting);
        } catch (pushErr) {
          console.error('[/api/finish] Warmup push error:', pushErr);
        }
      }
    }

    return NextResponse.json({
      status: 'success',
      ok: true,
      court: rpcRes.court || court,
      duration: Number(rpcRes.duration ?? 1),
      finishedPlayers: rpcRes.finished_players || [],
      autoMatched,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Finish match failed';
    console.error('[/api/finish] Error:', message);
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
