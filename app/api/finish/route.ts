import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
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
    const isAdmin = await isAdminRequest(req);
    const body = await req.json().catch(() => ({}));
    const court = String(body?.court || '').trim();
    const playerId = String(body?.playerId || '').trim();

    if (!court) {
      return NextResponse.json(
        { status: 'error', ok: false, error: 'MISSING_COURT', message: 'กรุณาระบุชื่อคอร์ท' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();

    // Non-admin player self-finish: allowed ONLY when Admin enabled AllowPlayerFinish
    // AND the caller is actually one of the 4 players currently playing on that court.
    if (!isAdmin) {
      const [cfgRes, courtRes] = await Promise.all([
        s
          .from('system_config')
          .select('value')
          .eq('key', 'AllowPlayerFinish')
          .maybeSingle(),
        s
          .from('active_courts')
          .select('court, p1_id, p2_id, p3_id, p4_id')
          .eq('court', court)
          .maybeSingle(),
      ]);

      if (cfgRes.error) {
        return NextResponse.json(
          { status: 'error', ok: false, error: cfgRes.error.message, message: cfgRes.error.message },
          { status: 500 }
        );
      }

      if (cfgRes.data?.value !== 'true') {
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            error: 'PLAYER_FINISH_DISABLED',
            message: 'แอดมินยังไม่ได้เปิดโหมดให้ผู้เล่นกดจบแมตช์เอง',
          },
          { status: 403 }
        );
      }

      if (courtRes.error || !courtRes.data) {
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            error: 'COURT_NOT_FOUND',
            message: 'ไม่พบคอร์ทที่กำลังเล่นอยู่ (อาจจบแมตช์ไปแล้ว)',
          },
          { status: 404 }
        );
      }

      const activeIds = [
        courtRes.data.p1_id,
        courtRes.data.p2_id,
        courtRes.data.p3_id,
        courtRes.data.p4_id,
      ]
        .map((x) => String(x || '').trim())
        .filter(Boolean);

      if (!playerId || !activeIds.includes(playerId)) {
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            error: 'NOT_IN_MATCH',
            message: 'เฉพาะผู้เล่นที่อยู่ในสนามนี้เท่านั้นที่สามารถกดจบแมตช์ได้',
          },
          { status: 403 }
        );
      }
    }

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
