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
    if (isPausedValue !== undefined) queueUpdate.is_paused = isPausedValue;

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
