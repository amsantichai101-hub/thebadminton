import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RpcResetDayResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  cleared?: Record<string, number>;
};

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const s = requireSupabaseAdmin();
    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_reset_day');

    if (rpcErr) {
      return NextResponse.json(
        { status: 'error', ok: false, error: rpcErr.message, message: rpcErr.message },
        { status: 500 }
      );
    }

    const rpcRes = (rpcRaw || {}) as RpcResetDayResult;
    if (!rpcRes.ok) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: rpcRes.error || 'RESET_FAILED',
          message: rpcRes.message || 'รีเซ็ตระบบไม่สำเร็จ',
        },
        { status: 500 }
      );
    }

    // Best-effort clear daily PlayerMoods (non-fatal)
    try {
      const { error: moodErr } = await s
        .from('system_config')
        .upsert({ key: 'PlayerMoods', value: '{}' }, { onConflict: 'key' });
      if (moodErr) {
        console.error('[/api/reset-day] Clear PlayerMoods warning:', moodErr.message);
      }
    } catch (moodCatchErr) {
      console.error('[/api/reset-day] Clear PlayerMoods error:', moodCatchErr);
    }

    invalidateStateCache();
    return NextResponse.json({
      status: 'success',
      ok: true,
      cleared: rpcRes.cleared ?? {},
      message: 'System Reset for the new day',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Reset day failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
