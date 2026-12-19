import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  buildTodayHistoryFromLogs,
  buildTodayPlayCountMap,
  invalidateStateCache,
  isTimestampInSessionDay,
  mapWaitingRow,
  type MatchLogMini,
} from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { getBangkokDayRange, getSessionWindowBounds } from '@/lib/time';
import {
  normalizeMatchMode,
  parseAutoSlotOverrides,
  parseMatchRules,
  type AutoSlotOverridesMap,
  type ManualPreviewRow,
  type WaitingPlayer,
} from '@/lib/types';
import {
  addMatchToHistoryIndex,
  buildHistoryIndex,
  buildMatchSignature,
  extractBestMatch,
  generatePreviewQueue,
} from '@/utils/matchmaking';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Reshuffles an UNLOCKED auto-generated preview match in-place WITHOUT locking it or any other auto queue.
 * - Locked manual queues remain untouched.
 * - Earlier unlocked auto queues remain unlocked in their current slots.
 * - The target auto slot gets a fresh pairing from the remaining waiting pool (excluding recent reshuffles).
 * - All subsequent unlocked slots (> targetAutoSlot) are cleared so they recalculate freshly from remaining waiters.
 */
export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const targetMatchId = String(body?.matchId || '').trim();

    if (!targetMatchId) {
      return NextResponse.json(
        { ok: false, error: 'MISSING_MATCH_ID', message: 'กรุณาระบุคิวที่ต้องการสุ่มใหม่' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    const now = new Date();
    const { startIso: todayStartIso, endIso: todayEndIso } = getBangkokDayRange();

    const [configRes, courtsRes, waitingRes, manualRes, logsRes] = await Promise.all([
      s
        .from('system_config')
        .select('key, value')
        .in('key', ['MatchMode', 'MatchRules', 'AutoSlotOverrides', 'PlayStartTime', 'PlayEndTime']),
      s.from('active_courts').select('p1_id, p2_id, p3_id, p4_id'),
      s
        .from('player_queue')
        .select('id, name, skill, ts, type, play_count, is_paused')
        .order('ts', { ascending: true })
        .order('id', { ascending: true }),
      s
        .from('manual_previews')
        .select('id, court_name, p1_id, p2_id, p3_id, p4_id, is_manual, created_at')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
      s
        .from('match_logs')
        .select('id, action, court, player_id, match_group, duration, ts')
        .gte('ts', todayStartIso)
        .lte('ts', todayEndIso)
        .order('ts', { ascending: false })
        .limit(1000),
    ]);

    if (configRes.error) throw configRes.error;
    if (courtsRes.error) throw courtsRes.error;
    if (waitingRes.error) throw waitingRes.error;
    if (manualRes.error) throw manualRes.error;
    if (logsRes.error) throw logsRes.error;

    const cfgMap = new Map<string, string>();
    for (const r of configRes.data || []) cfgMap.set(String(r.key), String(r.value ?? ''));

    const playStartTime = cfgMap.get('PlayStartTime') || '20:00';
    const playEndTime = cfgMap.get('PlayEndTime') || '22:30';
    const bounds = getSessionWindowBounds(playStartTime, playEndTime, now);
    const sessionDayStartMs = new Date(
      bounds.valid ? getBangkokDayRange(bounds.sessionDate).startIso : todayStartIso
    ).getTime();

    const rawMode = cfgMap.get('MatchMode');
    const configuredMode = normalizeMatchMode(rawMode);
    const effectiveMode = configuredMode === 'manual' ? 'balanced' : configuredMode;
    const matchRules = parseMatchRules(cfgMap.get('MatchRules'), rawMode);
    const currentOverrides = parseAutoSlotOverrides(cfgMap.get('AutoSlotOverrides'));

    const activePlayerIds = new Set<string>();
    for (const row of courtsRes.data || []) {
      for (const pid of [row.p1_id, row.p2_id, row.p3_id, row.p4_id]) {
        if (pid) activePlayerIds.add(String(pid));
      }
    }

    const todayLogs = (logsRes.data || []) as MatchLogMini[];
    const todayPlayCounts = buildTodayPlayCountMap(todayLogs);
    const waiting: WaitingPlayer[] = (waitingRes.data || [])
      .map((r) => {
        const rec = r as Record<string, unknown>;
        const pid = String(rec.id ?? '');
        return mapWaitingRow(rec, todayPlayCounts.get(pid) ?? 0);
      })
      .filter(
        (p) =>
          Boolean(p.id) &&
          !activePlayerIds.has(p.id) &&
          isTimestampInSessionDay(p.ts || p.timestamp, sessionDayStartMs)
      );

    const manualRows = ((manualRes.data || []) as ManualPreviewRow[]).filter(
      (r) => !r.created_at || isTimestampInSessionDay(r.created_at, sessionDayStartMs)
    );
    const todayHistory = buildTodayHistoryFromLogs(todayLogs);
    const currentPreviews = generatePreviewQueue(
      waiting,
      manualRows,
      configuredMode,
      todayHistory,
      now,
      matchRules,
      currentOverrides
    );

    const targetIndex = currentPreviews.findIndex((m) => m.matchId === targetMatchId);
    if (targetIndex === -1) {
      return NextResponse.json(
        { ok: false, error: 'MATCH_NOT_FOUND', message: 'ไม่พบคิวที่ต้องการสุ่มใหม่ (คิวอาจเปลี่ยนไปแล้ว)' },
        { status: 404 }
      );
    }

    const targetMatch = currentPreviews[targetIndex];
    if (targetMatch.isManual) {
      return NextResponse.json(
        {
          ok: false,
          error: 'MATCH_IS_LOCKED',
          message: 'คิวนี้ถูกล็อกไว้แล้ว กรุณากดยกเลิกล็อกก่อนหากต้องการสุ่มใหม่',
        },
        { status: 409 }
      );
    }

    // 0-based index among unlocked auto-generated queues (strictly excluding locked manual queues)
    const targetAutoSlot = currentPreviews
      .slice(0, targetIndex)
      .filter((m) => !m.isManual).length;

    const lockedPlayerIds = new Set<string>();
    const workingIndex = buildHistoryIndex(todayHistory, now);

    // 1) Reserve all explicitly locked manual queues
    for (const m of currentPreviews) {
      if (!m.isManual) continue;
      m.teams.flat().forEach((p) => lockedPlayerIds.add(String(p.id)));
      addMatchToHistoryIndex(
        workingIndex,
        [m.teams[0][0].id, m.teams[0][1].id],
        [m.teams[1][0].id, m.teams[1][1].id]
      );
    }

    // 2) Reserve players in earlier unlocked slots (0 .. targetAutoSlot - 1) WITHOUT locking them
    for (let i = 0; i < targetIndex; i++) {
      const m = currentPreviews[i];
      if (m.isManual) continue;
      m.teams.flat().forEach((p) => lockedPlayerIds.add(String(p.id)));
      addMatchToHistoryIndex(
        workingIndex,
        [m.teams[0][0].id, m.teams[0][1].id],
        [m.teams[1][0].id, m.teams[1][1].id]
      );
    }

    // 3) Pool = everyone waiting from targetAutoSlot onwards (includes targetMatch + all later unlocked queues)
    const availableWaiters = waiting.filter(
      (p) => !p.isPaused && !lockedPlayerIds.has(String(p.id))
    );
    if (availableWaiters.length < 4) {
      return NextResponse.json(
        { ok: false, error: 'INSUFFICIENT_PLAYERS', message: 'ผู้เล่นรอคิวว่างไม่ครบ 4 คน ไม่สามารถสุ่มใหม่ได้' },
        { status: 409 }
      );
    }

    const currentSig = buildMatchSignature(
      [targetMatch.teams[0][0].id, targetMatch.teams[0][1].id],
      [targetMatch.teams[1][0].id, targetMatch.teams[1][1].id]
    );

    const prevExcludes = currentOverrides[String(targetAutoSlot)]?.excludeKeys || [];
    const nextExcludes = Array.from(new Set([...prevExcludes, currentSig])).slice(-8);

    // Shuffle tail beyond #0 so repeated clicks explore fresh combinations across the remaining pool
    const makeCandidatePool = () => {
      const copy = [...availableWaiters];
      if (copy.length > 4) {
        for (let i = copy.length - 1; i > 1; i--) {
          const j = 1 + Math.floor(Math.random() * i);
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
      }
      return copy;
    };

    let bestMatch = extractBestMatch(makeCandidatePool(), workingIndex, now, effectiveMode, {
      seed: Math.floor(Math.random() * 0xffffffff),
      excludeMatchKeys: new Set(nextExcludes),
      rules: matchRules,
    });

    // If all recent combinations were excluded, relax exclusion to just the immediately shown pair
    if (
      !bestMatch ||
      buildMatchSignature(
        [bestMatch.teams[0][0].id, bestMatch.teams[0][1].id],
        [bestMatch.teams[1][0].id, bestMatch.teams[1][1].id]
      ) === currentSig
    ) {
      bestMatch = extractBestMatch(makeCandidatePool(), workingIndex, now, effectiveMode, {
        seed: Math.floor(Math.random() * 0xffffffff),
        excludeMatchKeys: new Set([currentSig]),
        rules: matchRules,
      });
    }

    if (!bestMatch) {
      return NextResponse.json(
        { ok: false, error: 'NO_ALTERNATIVE', message: 'ไม่สามารถจัดคู่ใหม่ได้ในขณะนี้' },
        { status: 409 }
      );
    }

    // Build next AutoSlotOverrides:
    // - Keep overrides strictly < targetAutoSlot (still unlocked)
    // - Set targetAutoSlot to the new reshuffled match
    // - Drop all overrides > targetAutoSlot so all later unlocked queues recalculate freshly!
    const nextOverrides: AutoSlotOverridesMap = {};
    for (const [slotStr, ov] of Object.entries(currentOverrides)) {
      const slotNum = Number(slotStr);
      if (Number.isInteger(slotNum) && slotNum >= 0 && slotNum < targetAutoSlot) {
        nextOverrides[slotStr] = ov;
      }
    }

    const newIds: [string, string, string, string] = [
      String(bestMatch.teams[0][0].id),
      String(bestMatch.teams[0][1].id),
      String(bestMatch.teams[1][0].id),
      String(bestMatch.teams[1][1].id),
    ];

    nextOverrides[String(targetAutoSlot)] = {
      ids: newIds,
      excludeKeys: nextExcludes,
      updatedAt: now.toISOString(),
    };

    const { error: saveErr } = await s
      .from('system_config')
      .upsert(
        { key: 'AutoSlotOverrides', value: JSON.stringify(nextOverrides) },
        { onConflict: 'key' }
      );
    if (saveErr) throw saveErr;

    invalidateStateCache();
    return NextResponse.json({
      ok: true,
      matchId: targetMatchId,
      autoSlot: targetAutoSlot,
      isManual: false,
      isDuplicate: bestMatch.isDuplicate,
      reasons: bestMatch.reasons,
      qualityTag: bestMatch.isDuplicate ? 'ซ้ำวันนี้' : 'สุ่มใหม่',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Reshuffle failed';
    return NextResponse.json({ ok: false, error: message, message }, { status: 500 });
  }
}
