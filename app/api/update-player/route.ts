import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function stripPausedTag(name: string): string {
  return name.replace(/\s*\(พัก\)\s*/g, '').trim();
}

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const targetId = String(body?.oldId ?? body?.id ?? '').trim();
    const nextId = String(body?.newId ?? targetId).trim();

    if (!targetId || !nextId) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาระบุรหัสผู้เล่น' },
        { status: 400 }
      );
    }

    const hasName = typeof body?.name === 'string' && body.name.trim().length > 0;
    const rawName = hasName ? String(body.name) : '';
    const cleanedName = hasName ? stripPausedTag(rawName) : undefined;

    const hasExplicitPause =
      typeof body?.isPaused === 'boolean' || typeof body?.is_paused === 'boolean';
    const isPausedValue: boolean | undefined = hasExplicitPause
      ? Boolean(body.isPaused ?? body.is_paused)
      : undefined;

    const hasSkill = body?.skill !== undefined && body?.skill !== null && body?.skill !== '';
    let normalizedSkill: number | undefined;
    if (hasSkill) {
      const parsed = Number(body.skill);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 5) {
        return NextResponse.json(
          { status: 'error', ok: false, message: 'ระดับฝีมือ (skill) ต้องอยู่ระหว่าง 1.0 ถึง 5.0' },
          { status: 400 }
        );
      }
      // Preserve decimal precision (e.g. 2.5, 3.5) without integer rounding
      normalizedSkill = Math.round(parsed * 10) / 10;
    }

    const s = requireSupabaseAdmin();

    // Guard ID renames so active matches & locked queues stay intact and no duplicate IDs occur
    if (nextId !== targetId) {
      const [activeRes, regDupRes, queueDupRes, pendingDupRes] = await Promise.all([
        s.from('active_courts').select('court, p1_id, p2_id, p3_id, p4_id'),
        s.from('player_registry').select('id').eq('id', nextId).limit(1),
        s.from('player_queue').select('id').eq('id', nextId).limit(1),
        s.from('pending_queue').select('id').eq('id', nextId).limit(1),
      ]);

      if (activeRes.error) {
        return NextResponse.json(
          { status: 'error', ok: false, error: activeRes.error.message, message: activeRes.error.message },
          { status: 500 }
        );
      }
      if (regDupRes.error || queueDupRes.error || pendingDupRes.error) {
        const errMsg =
          regDupRes.error?.message ||
          queueDupRes.error?.message ||
          pendingDupRes.error?.message ||
          'ตรวจสอบรหัสผู้เล่นไม่สำเร็จ';
        return NextResponse.json(
          { status: 'error', ok: false, error: errMsg, message: errMsg },
          { status: 500 }
        );
      }

      const activeCourts = activeRes.data || [];
      const playingCourt = activeCourts.find((row) =>
        [row.p1_id, row.p2_id, row.p3_id, row.p4_id].some(
          (pid) => String(pid ?? '').trim() === targetId
        )
      );
      if (playingCourt) {
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            error: 'PLAYER_CURRENTLY_PLAYING',
            message: `ผู้เล่นกำลังเล่นอยู่ใน ${playingCourt.court} กรุณาจบแมตช์ก่อนเปลี่ยนรหัสผู้เล่น`,
          },
          { status: 409 }
        );
      }

      const nextIdPlaying = activeCourts.some((row) =>
        [row.p1_id, row.p2_id, row.p3_id, row.p4_id].some(
          (pid) => String(pid ?? '').trim() === nextId
        )
      );
      if (
        nextIdPlaying ||
        (regDupRes.data && regDupRes.data.length > 0) ||
        (queueDupRes.data && queueDupRes.data.length > 0) ||
        (pendingDupRes.data && pendingDupRes.data.length > 0)
      ) {
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            error: 'DUPLICATE_PLAYER_ID',
            message: `รหัสผู้เล่น "${nextId}" มีอยู่ในระบบแล้ว ไม่สามารถเปลี่ยนซ้ำได้`,
          },
          { status: 409 }
        );
      }
    }

    // Build table-specific payloads
    const regUpdate: Record<string, unknown> = {};
    if (nextId !== targetId) regUpdate.id = nextId;
    if (cleanedName !== undefined) regUpdate.name = cleanedName;
    if (normalizedSkill !== undefined) regUpdate.latest_skill = normalizedSkill;

    const pendingUpdate: Record<string, unknown> = {};
    if (nextId !== targetId) pendingUpdate.id = nextId;
    if (cleanedName !== undefined) pendingUpdate.name = cleanedName;
    if (normalizedSkill !== undefined) pendingUpdate.skill = normalizedSkill;

    const queueUpdate: Record<string, unknown> = {};
    if (nextId !== targetId) queueUpdate.id = nextId;
    if (cleanedName !== undefined) queueUpdate.name = cleanedName;
    if (normalizedSkill !== undefined) queueUpdate.skill = normalizedSkill;
    if (isPausedValue !== undefined) {
      queueUpdate.is_paused = isPausedValue;
      // Strip legacy "(พัก)" tag from name when unpausing so stateCache won't keep marking them paused
      if (isPausedValue === false && cleanedName === undefined) {
        const { data: curRow } = await s
          .from('player_queue')
          .select('name')
          .eq('id', targetId)
          .maybeSingle();
        if (curRow?.name && String(curRow.name).includes('(พัก)')) {
          queueUpdate.name = stripPausedTag(String(curRow.name));
        }
      }
    }

    if (
      Object.keys(regUpdate).length === 0 &&
      Object.keys(pendingUpdate).length === 0 &&
      Object.keys(queueUpdate).length === 0
    ) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'ไม่มีข้อมูลที่ต้องการอัปเดต' },
        { status: 400 }
      );
    }

    const ops: Array<PromiseLike<{ error: { message: string } | null }>> = [];

    if (Object.keys(regUpdate).length > 0) {
      ops.push(s.from('player_registry').update(regUpdate).eq('id', targetId));
    }
    if (Object.keys(pendingUpdate).length > 0) {
      ops.push(s.from('pending_queue').update(pendingUpdate).eq('id', targetId));
    }
    if (Object.keys(queueUpdate).length > 0) {
      ops.push(s.from('player_queue').update(queueUpdate).eq('id', targetId));
    }
    if (nextId !== targetId) {
      ops.push(s.from('manual_previews').update({ p1_id: nextId }).eq('p1_id', targetId));
      ops.push(s.from('manual_previews').update({ p2_id: nextId }).eq('p2_id', targetId));
      ops.push(s.from('manual_previews').update({ p3_id: nextId }).eq('p3_id', targetId));
      ops.push(s.from('manual_previews').update({ p4_id: nextId }).eq('p4_id', targetId));
    }

    const results = await Promise.all(ops);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: failed.error.message, message: failed.error.message },
        { status: 500 }
      );
    }

    invalidateStateCache();
    return NextResponse.json({
      status: 'success',
      ok: true,
      id: nextId,
      ...(cleanedName !== undefined ? { name: cleanedName } : {}),
      ...(normalizedSkill !== undefined ? { skill: normalizedSkill } : {}),
      ...(isPausedValue !== undefined ? { isPaused: isPausedValue } : {}),
      message: 'อัปเดตข้อมูลเรียบร้อยแล้ว',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Update player failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
