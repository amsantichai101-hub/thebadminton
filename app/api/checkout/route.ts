import { NextResponse } from 'next/server';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawInput = String(body?.id || '').trim();

    if (!rawInput) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาระบุรหัสผู้เล่นหรือชื่อ' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();

    // Resolve input as either exact player ID or case-insensitive Display Name in active queues
    let resolvedId = rawInput;
    let resolvedName: string | null = null;
    let resolvedSkill: number | null = null;

    const [waitingRes, pendingRes, activeRes] = await Promise.all([
      s.from('player_queue').select('id, name, skill'),
      s.from('pending_queue').select('id, name, skill'),
      s.from('active_courts').select('court, p1_id, p1_name, p2_id, p2_name, p3_id, p3_name, p4_id, p4_name'),
    ]);

    if (waitingRes.error) throw waitingRes.error;
    if (pendingRes.error) throw pendingRes.error;
    if (activeRes.error) throw activeRes.error;

    const lowerInput = rawInput.toLowerCase();
    const cleanName = (n?: string | null) =>
      String(n || '')
        .replace(/\s*\(พัก\)\s*/g, '')
        .trim()
        .toLowerCase();

    const activeCourts = activeRes.data || [];
    const activeMatch = activeCourts.find((c) => {
      const slots = [
        { id: c.p1_id, name: c.p1_name },
        { id: c.p2_id, name: c.p2_name },
        { id: c.p3_id, name: c.p3_name },
        { id: c.p4_id, name: c.p4_name },
      ];
      return slots.some(
        (slot) =>
          String(slot.id || '').trim() === rawInput ||
          (slot.name && cleanName(slot.name) === lowerInput)
      );
    });

    if (activeMatch) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'PLAYER_CURRENTLY_PLAYING',
          message: `ผู้เล่นกำลังลงสนามอยู่ในคอร์ท ${activeMatch.court} กรุณาจบแมตช์ก่อนออกจากคิว`,
        },
        { status: 409 }
      );
    }

    const combinedQueue = [...(waitingRes.data || []), ...(pendingRes.data || [])];
    const matchedRow =
      combinedQueue.find((r) => String(r.id || '').trim() === rawInput) ||
      combinedQueue.find((r) => cleanName(r.name) === lowerInput);

    if (matchedRow) {
      resolvedId = String(matchedRow.id).trim();
      resolvedName = String(matchedRow.name || '').replace(/\s*\(พัก\)\s*/g, '').trim() || null;
      resolvedSkill = matchedRow.skill != null ? Number(matchedRow.skill) : null;
    }

    const [regRes, delPending, delWaiting, delM1, delM2, delM3, delM4] = await Promise.all([
      s.from('player_registry').select('name, latest_skill').eq('id', resolvedId).maybeSingle(),
      s.from('pending_queue').delete().eq('id', resolvedId),
      s.from('player_queue').delete().eq('id', resolvedId),
      // Remove any manual preview referencing this player to prevent ghost queues
      s.from('manual_previews').delete().eq('p1_id', resolvedId),
      s.from('manual_previews').delete().eq('p2_id', resolvedId),
      s.from('manual_previews').delete().eq('p3_id', resolvedId),
      s.from('manual_previews').delete().eq('p4_id', resolvedId),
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
    const logName = playerInfo?.name || resolvedName;
    if (logName) {
      const { error: logErr } = await s.from('match_logs').insert({
        player_id: resolvedId,
        player_name: logName,
        skill: playerInfo?.latest_skill ?? resolvedSkill ?? 2,
        action: 'Sign Out / Leave Queue',
        duration: 0,
      });
      if (logErr) {
        console.error('[/api/checkout] Failed to log sign-out:', logErr.message);
      }
    }

    invalidateStateCache();
    return NextResponse.json({ status: 'success', ok: true, id: resolvedId });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Checkout failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
