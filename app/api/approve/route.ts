import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { runServerAutoMatch } from '@/lib/autoMatch';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RpcApproveResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  approved_count?: number;
  approved_ids?: string[];
};

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body?.ids)
      ? body.ids
      : body?.id != null
        ? [body.id]
        : [];

    const ids = Array.from(
      new Set(rawIds.map((x) => String(x || '').trim()).filter(Boolean))
    );

    if (ids.length === 0) {
      return NextResponse.json(
        { status: 'error', ok: false, error: 'EMPTY_IDS', message: 'ไม่มีรายชื่อที่ต้องการอนุมัติ' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_approve_players', {
      p_ids: ids,
    });

    if (rpcErr) {
      return NextResponse.json(
        { status: 'error', ok: false, error: rpcErr.message, message: rpcErr.message },
        { status: 500 }
      );
    }

    const rpcRes = (rpcRaw || {}) as RpcApproveResult;
    if (!rpcRes.ok) {
      const statusCode = rpcRes.error === 'NOT_FOUND' ? 404 : 400;
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: rpcRes.error || 'APPROVE_FAILED',
          message: rpcRes.message || 'ไม่พบผู้เล่นใน Pending Queue',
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
        console.error('[/api/approve] runServerAutoMatch error:', err);
      }
    }

    return NextResponse.json({
      status: 'success',
      ok: true,
      approvedCount: Number(rpcRes.approved_count ?? 0),
      approvedIds: rpcRes.approved_ids ?? [],
      autoMatched,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Approve failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
