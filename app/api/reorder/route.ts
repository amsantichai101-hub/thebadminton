import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RpcReorderResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  player_id?: string;
  swapped_with?: string;
  direction?: string | null;
};

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const playerId = String(body?.playerId ?? body?.id ?? body?.draggedId ?? '').trim();
    const direction = String(body?.direction ?? '').trim().toLowerCase();
    const targetId = body?.targetId != null ? String(body.targetId).trim() : '';

    if (!playerId) {
      return NextResponse.json(
        { ok: false, success: false, error: 'MISSING_PLAYER_ID', message: 'กรุณาระบุรหัสผู้เล่น' },
        { status: 400 }
      );
    }

    if (!targetId && direction !== 'up' && direction !== 'down') {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          error: 'INVALID_DIRECTION',
          message: 'กรุณาระบุ direction (up/down) หรือ targetId',
        },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_reorder_queue', {
      p_player_id: playerId,
      p_direction: direction || 'up',
      p_target_id: targetId || null,
    });

    if (rpcErr) {
      return NextResponse.json(
        { ok: false, success: false, error: rpcErr.message, message: rpcErr.message },
        { status: 500 }
      );
    }

    const rpcRes = (rpcRaw || {}) as RpcReorderResult;
    if (!rpcRes.ok) {
      const statusCode = rpcRes.error === 'PLAYER_NOT_FOUND' ? 404 : 400;
      return NextResponse.json(
        {
          ok: false,
          success: false,
          error: rpcRes.error || 'REORDER_FAILED',
          message: rpcRes.message || 'ไม่สามารถเลื่อนลำดับคิวได้',
        },
        { status: statusCode }
      );
    }

    invalidateStateCache();
    return NextResponse.json({
      ok: true,
      success: true,
      playerId: rpcRes.player_id,
      swappedWith: rpcRes.swapped_with,
      direction: rpcRes.direction,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Reorder failed';
    return NextResponse.json({ ok: false, success: false, error: message, message }, { status: 500 });
  }
}
