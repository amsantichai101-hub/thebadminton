import { NextResponse } from 'next/server';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const id = String(body?.id || '').trim();

    if (!id) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาระบุรหัสผู้เล่น' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();

    const [regRes, delPending, delWaiting, delM1, delM2, delM3, delM4] = await Promise.all([
      s.from('player_registry').select('name, latest_skill').eq('id', id).maybeSingle(),
      s.from('pending_queue').delete().eq('id', id),
      s.from('player_queue').delete().eq('id', id),
      // Remove any manual preview referencing this player to prevent ghost queues
      s.from('manual_previews').delete().eq('p1_id', id),
      s.from('manual_previews').delete().eq('p2_id', id),
      s.from('manual_previews').delete().eq('p3_id', id),
      s.from('manual_previews').delete().eq('p4_id', id),
    ]);

    const firstError =
      delPending.error || delWaiting.error || delM1.error || delM2.error || delM3.error || delM4.error;
    if (firstError) {
      return NextResponse.json(
        { status: 'error', ok: false, error: firstError.message, message: firstError.message },
        { status: 500 }
      );
    }

    const playerInfo = regRes.data;
    if (playerInfo) {
      const { error: logErr } = await s.from('match_logs').insert({
        player_id: id,
        player_name: playerInfo.name,
        skill: playerInfo.latest_skill ?? 2,
        action: 'Sign Out / Leave Queue',
        duration: 0,
      });
      if (logErr) {
        console.error('[/api/checkout] Failed to log sign-out:', logErr.message);
      }
    }

    invalidateStateCache();
    return NextResponse.json({ status: 'success', ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Checkout failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
