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

async function runDirectSafeReset(): Promise<Record<string, number>> {
  const s = requireSupabaseAdmin();

  // Always include an explicit WHERE clause (.not(..., 'is', null)) to satisfy Supabase pg_safeupdate
  const delSlots = await s
    .from('active_court_players')
    .delete()
    .not('court', 'is', null);
  if (delSlots.error) throw delSlots.error;

  const delCourts = await s
    .from('active_courts')
    .delete({ count: 'exact' })
    .not('court', 'is', null);
  if (delCourts.error) throw delCourts.error;

  const delWaiting = await s
    .from('player_queue')
    .delete({ count: 'exact' })
    .not('id', 'is', null);
  if (delWaiting.error) throw delWaiting.error;

  const delPending = await s
    .from('pending_queue')
    .delete({ count: 'exact' })
    .not('id', 'is', null);
  if (delPending.error) throw delPending.error;

  const delPreviews = await s
    .from('manual_previews')
    .delete({ count: 'exact' })
    .not('id', 'is', null);
  if (delPreviews.error) throw delPreviews.error;

  const resetGuestCounter = await s
    .from('system_config')
    .upsert({ key: 'GUEST_COUNTER_LAST', value: '0' }, { onConflict: 'key' });
  if (resetGuestCounter.error) {
    console.error('[/api/reset-day] Reset GUEST_COUNTER_LAST warning:', resetGuestCounter.error.message);
  }

  return {
    active_courts: delCourts.count ?? 0,
    player_queue: delWaiting.count ?? 0,
    pending_queue: delPending.count ?? 0,
    manual_previews: delPreviews.count ?? 0,
  };
}

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const s = requireSupabaseAdmin();
    let cleared: Record<string, number> = {};

    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_reset_day');

    if (rpcErr) {
      // Fallback when Supabase pg_safeupdate rejects unqualified DELETE inside rpc_reset_day
      console.warn('[/api/reset-day] rpc_reset_day fallback triggered:', rpcErr.message);
      cleared = await runDirectSafeReset();
    } else {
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
      cleared = rpcRes.cleared ?? {};
    }

    // Best-effort clear daily PlayerMoods & session schedule trackers (non-fatal)
    try {
      const { error: cfgResetErr } = await s
        .from('system_config')
        .upsert(
          [
            { key: 'PlayerMoods', value: '{}' },
            { key: 'AutoSlotOverrides', value: '{}' },
            { key: 'ManualStartedCourts', value: '{}' },
            { key: 'ScheduledCourts', value: '[]' },
            { key: 'AutoApprove', value: 'false' },
            { key: 'CheckoutReminderLastSentAt', value: '' },
            { key: 'LastAutoEndAt', value: '' },
          ],
          { onConflict: 'key' }
        );
      if (cfgResetErr) {
        console.error('[/api/reset-day] Clear daily config warning:', cfgResetErr.message);
      }
    } catch (moodCatchErr) {
      console.error('[/api/reset-day] Clear daily config error:', moodCatchErr);
    }

    invalidateStateCache();
    return NextResponse.json({
      status: 'success',
      ok: true,
      cleared,
      message: 'System Reset for the new day',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Reset day failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
