import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache, resolveNextWarmupPlayers } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { sendMatchStartNotifications } from '@/lib/webpush';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RpcStartMatchResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  court?: string;
  match_group?: string;
  players?: Array<{ id: string; name: string; skill?: number; type?: string }>;
  next_waiting?: Array<{ id: string; name: string }>;
};

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body?.ids) ? body.ids : [];
    const orderedUniqueIds: string[] = [];
    for (const raw of rawIds) {
      const id = String(raw || '').trim();
      if (id && !orderedUniqueIds.includes(id)) {
        orderedUniqueIds.push(id);
      }
    }

    if (orderedUniqueIds.length !== 4) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'INVALID_PLAYERS',
          message: 'กรุณาเลือกผู้เล่น 4 คนที่ไม่ซ้ำกัน',
        },
        { status: 400 }
      );
    }

    const court = body?.court != null ? String(body.court).trim() : '';
    const manualPreviewId =
      body?.manualPreviewId != null && Number.isFinite(Number(body.manualPreviewId))
        ? Number(body.manualPreviewId)
        : null;
    const manualCourtName =
      body?.manualCourtName != null && String(body.manualCourtName).trim()
        ? String(body.manualCourtName).trim()
        : null;

    const s = requireSupabaseAdmin();
    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_start_match', {
      p_court: court,
      p_player_ids: orderedUniqueIds,
      p_manual_preview_id: manualPreviewId,
      p_manual_court_name: manualCourtName,
    });

    if (rpcErr) {
      return NextResponse.json(
        { status: 'error', ok: false, error: rpcErr.message, message: rpcErr.message },
        { status: 500 }
      );
    }

    const rpcRes = (rpcRaw || {}) as RpcStartMatchResult;
    if (!rpcRes.ok) {
      const badRequestErrors = new Set(['INVALID_PLAYERS', 'DUPLICATE_PLAYERS']);
      const statusCode = rpcRes.error && badRequestErrors.has(rpcRes.error) ? 400 : 409;
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: rpcRes.error || 'START_MATCH_FAILED',
          message: rpcRes.message || 'ไม่สามารถจัดลงสนามได้',
        },
        { status: statusCode }
      );
    }

    invalidateStateCache();

    const startedPlayers = (rpcRes.players || []).map((p) => ({
      id: String(p.id),
      name: String(p.name),
    }));
    const rpcNextWaiting = (rpcRes.next_waiting || []).map((p) => ({
      id: String(p.id),
      name: String(p.name),
    }));
    const nextWaiting = await resolveNextWarmupPlayers(rpcNextWaiting);
    const assignedCourt = String(rpcRes.court || court);

    try {
      await sendMatchStartNotifications(
        [{ court: assignedCourt, players: startedPlayers }],
        nextWaiting
      );
    } catch (pushErr) {
      console.error('[/api/manual-match] Web Push error:', pushErr);
    }

    return NextResponse.json({
      status: 'success',
      ok: true,
      court: assignedCourt,
      matchGroup: rpcRes.match_group,
      players: rpcRes.players || [],
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Manual match failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
