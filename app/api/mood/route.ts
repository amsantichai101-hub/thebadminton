import { NextResponse } from 'next/server';
import { invalidateStateCache, parsePlayerMoods } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import type { PlayerMood } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function sanitizeEmoji(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim();
  return Array.from(cleaned).slice(0, 8).join('').trim();
}

function sanitizeLabel(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>&"']/g, '')
    .trim();
  return Array.from(cleaned).slice(0, 16).join('').trim();
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const playerId = String(body?.playerId ?? '').trim();

    if (!playerId) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาระบุรหัสผู้เล่น (playerId)' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    const [queueRes, pendingRes, activeRes, configRes] = await Promise.all([
      s.from('player_queue').select('id'),
      s.from('pending_queue').select('id'),
      s.from('active_courts').select('p1_id, p2_id, p3_id, p4_id'),
      s.from('system_config').select('value').eq('key', 'PlayerMoods').maybeSingle(),
    ]);

    if (queueRes.error) throw queueRes.error;
    if (pendingRes.error) throw pendingRes.error;
    if (activeRes.error) throw activeRes.error;
    if (configRes.error) throw configRes.error;

    const activeIds = new Set<string>();
    for (const r of queueRes.data || []) {
      const id = String(r.id ?? '').trim();
      if (id) activeIds.add(id);
    }
    for (const r of pendingRes.data || []) {
      const id = String(r.id ?? '').trim();
      if (id) activeIds.add(id);
    }
    for (const r of activeRes.data || []) {
      for (const pid of [r.p1_id, r.p2_id, r.p3_id, r.p4_id]) {
        const id = String(pid ?? '').trim();
        if (id) activeIds.add(id);
      }
    }

    if (!activeIds.has(playerId)) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'PLAYER_NOT_ACTIVE',
          message: 'ไม่พบผู้เล่นในคิวรอหรือในสนามขณะนี้',
        },
        { status: 404 }
      );
    }

    const currentMoods = parsePlayerMoods(configRes.data?.value);
    const prunedMoods: Record<string, PlayerMood> = {};
    for (const [pid, mood] of Object.entries(currentMoods)) {
      if (activeIds.has(pid)) {
        prunedMoods[pid] = mood;
      }
    }

    const cleanEmoji = sanitizeEmoji(body?.emoji);
    const shouldClear = body?.clear === true || !cleanEmoji;

    let savedMood: PlayerMood | null = null;
    if (shouldClear) {
      delete prunedMoods[playerId];
    } else {
      const cleanLabel = sanitizeLabel(body?.label);
      savedMood = {
        emoji: cleanEmoji,
        ...(cleanLabel ? { label: cleanLabel } : {}),
        updatedAt: new Date().toISOString(),
      };
      prunedMoods[playerId] = savedMood;
    }

    const { error: saveErr } = await s
      .from('system_config')
      .upsert(
        { key: 'PlayerMoods', value: JSON.stringify(prunedMoods) },
        { onConflict: 'key' }
      );

    if (saveErr) {
      return NextResponse.json(
        { status: 'error', ok: false, error: saveErr.message, message: saveErr.message },
        { status: 500 }
      );
    }

    invalidateStateCache();
    return NextResponse.json({
      status: 'success',
      ok: true,
      mood: savedMood,
      playerMoods: prunedMoods,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update player mood';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
