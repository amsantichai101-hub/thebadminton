import { NextResponse } from 'next/server';
import { computeNameSimilarity, normalizePlayerName } from '@/lib/nameMatch';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawInput = String(body?.id || body?.query || body?.name || '').trim();
    const allowMissing = Boolean(body?.allowMissing);

    if (!rawInput) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาระบุชื่อหรือรหัสผู้เล่น' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();

    const [waitingRes, pendingRes, activeRes] = await Promise.all([
      s.from('player_queue').select('id, name, skill'),
      s.from('pending_queue').select('id, name, skill'),
      s.from('active_courts').select('court, p1_id, p1_name, p2_id, p2_name, p3_id, p3_name, p4_id, p4_name'),
    ]);

    if (waitingRes.error) throw waitingRes.error;
    if (pendingRes.error) throw pendingRes.error;
    if (activeRes.error) throw activeRes.error;

    const normalizedInput = normalizePlayerName(rawInput);

    // 1) Block sign-out if player is currently on an active court (by ID or Name)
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
          (slot.name && normalizePlayerName(slot.name) === normalizedInput)
      );
    });

    if (activeMatch) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'PLAYER_CURRENTLY_PLAYING',
          court: activeMatch.court,
          message: `ผู้เล่นกำลังลงสนามอยู่ในคอร์ท ${activeMatch.court} กรุณาจบแมตช์ก่อนออกจากคิว`,
        },
        { status: 409 }
      );
    }

    const combinedQueue = [...(waitingRes.data || []), ...(pendingRes.data || [])];

    // 2) Resolve exact ID first, then exact normalized name
    const exactIdRow = combinedQueue.find((r) => String(r.id || '').trim() === rawInput);
    let matchedRow = exactIdRow;

    if (!matchedRow) {
      const exactNameMatches = combinedQueue.filter(
        (r) => normalizePlayerName(r.name) === normalizedInput
      );
      if (exactNameMatches.length === 1) {
        matchedRow = exactNameMatches[0];
      } else if (exactNameMatches.length > 1) {
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            error: 'AMBIGUOUS_NAME',
            message: `พบชื่อ "${rawInput}" ซ้ำกัน ${exactNameMatches.length} คนในคิว กรุณาเลือกรายชื่อหรือระบุรหัส`,
            candidates: exactNameMatches.map((r) => ({
              id: String(r.id).trim(),
              name: String(r.name || '').replace(/\s*\(พัก\)\s*/g, '').trim(),
              skill: Number(r.skill ?? 2),
            })),
          },
          { status: 409 }
        );
      }
    }

    if (!matchedRow) {
      if (allowMissing) {
        return NextResponse.json({
          status: 'success',
          ok: true,
          id: rawInput,
          removed: false,
        });
      }

      // Return helpful similar suggestions from active queue so user can tap the right person
      const suggestions = combinedQueue
        .map((r) => ({
          id: String(r.id).trim(),
          name: String(r.name || '').replace(/\s*\(พัก\)\s*/g, '').trim(),
          skill: Number(r.skill ?? 2),
          similarity: Math.max(
            String(r.id || '').includes(rawInput) ? 0.85 : 0,
            computeNameSimilarity(rawInput, String(r.name || ''))
          ),
        }))
        .filter((c) => c.similarity >= 0.48)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 5);

      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'PLAYER_NOT_FOUND',
          message: `ไม่พบชื่อหรือรหัส "${rawInput}" ในคิวตอนนี้`,
          suggestions,
        },
        { status: 404 }
      );
    }

    const resolvedId = String(matchedRow.id).trim();
    const resolvedName = String(matchedRow.name || '').replace(/\s*\(พัก\)\s*/g, '').trim() || resolvedId;
    const resolvedSkill = matchedRow.skill != null ? Number(matchedRow.skill) : 2;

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
    return NextResponse.json({
      status: 'success',
      ok: true,
      id: resolvedId,
      name: resolvedName,
      removed: true,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Checkout failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
