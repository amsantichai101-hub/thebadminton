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
  parseMatchRules,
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

function extractTimeFromId(id: string): number {
  if (!id) return Date.now();
  const match = id.match(/-(\d{10,})/);
  return match ? parseInt(match[1], 10) : Date.now();
}

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const targetMatchId = String(body?.matchId || '').trim();
    const targetDbId =
      body?.dbId != null && String(body.dbId).trim() !== '' ? String(body.dbId).trim() : null;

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
        .in('key', ['MatchMode', 'MatchRules', 'PlayStartTime', 'PlayEndTime']),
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

    const matchModeRow = (configRes.data || []).find((r) => r.key === 'MatchMode');
    const matchRulesRow = (configRes.data || []).find((r) => r.key === 'MatchRules');
    const playStartTime = (configRes.data || []).find((r) => r.key === 'PlayStartTime')?.value || '20:00';
    const playEndTime = (configRes.data || []).find((r) => r.key === 'PlayEndTime')?.value || '22:30';
    const bounds = getSessionWindowBounds(playStartTime, playEndTime, now);
    const sessionDayStartMs = new Date(
      bounds.valid ? getBangkokDayRange(bounds.sessionDate).startIso : todayStartIso
    ).getTime();
    const configuredMode = normalizeMatchMode(matchModeRow?.value);
    const effectiveMode = configuredMode === 'manual' ? 'balanced' : configuredMode;
    const matchRules = parseMatchRules(matchRulesRow?.value, matchModeRow?.value);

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
      matchRules
    );
    const manualPreviews = currentPreviews.filter((m) => m.isManual);

    const targetIndex = currentPreviews.findIndex((m) => m.matchId === targetMatchId);
    if (targetIndex === -1) {
      return NextResponse.json(
        { ok: false, error: 'MATCH_NOT_FOUND', message: 'ไม่พบคิวที่ต้องการสุ่มใหม่ (คิวอาจเปลี่ยนไปแล้ว)' },
        { status: 404 }
      );
    }

    const targetMatch = currentPreviews[targetIndex];
    const precedingMatches = currentPreviews.slice(0, targetIndex);
    const existingManualIds = new Set(manualPreviews.map((m) => m.matchId));
    const lockedPlayerIds = new Set<string>();
    const workingIndex = buildHistoryIndex(todayHistory, now);

    // Protect all other locked manual previews & preceding matches so reshuffle never steals locked players
    for (const mp of manualPreviews) {
      if (mp.matchId === targetMatchId) continue;
      mp.teams.flat().forEach((p) => lockedPlayerIds.add(String(p.id)));
      addMatchToHistoryIndex(
        workingIndex,
        [mp.teams[0][0].id, mp.teams[0][1].id],
        [mp.teams[1][0].id, mp.teams[1][1].id]
      );
    }

    const upserts: Array<{
      court_name: string;
      p1_id: string;
      p2_id: string;
      p3_id: string;
      p4_id: string;
      is_manual: boolean;
    }> = [];

    for (let i = 0; i < precedingMatches.length; i++) {
      const m = precedingMatches[i];
      m.teams.flat().forEach((p) => lockedPlayerIds.add(String(p.id)));
      addMatchToHistoryIndex(
        workingIndex,
        [m.teams[0][0].id, m.teams[0][1].id],
        [m.teams[1][0].id, m.teams[1][1].id]
      );

      if (!existingManualIds.has(m.matchId)) {
        const timeOffset = Date.now() - 10000 + i;
        upserts.push({
          court_name: `U-pinned-${timeOffset}-${Math.floor(Math.random() * 10000)}`,
          p1_id: m.teams[0][0].id,
          p2_id: m.teams[0][1].id,
          p3_id: m.teams[1][0].id,
          p4_id: m.teams[1][1].id,
          is_manual: true,
        });
      }
    }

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

    // Shuffle tail slightly while keeping today's history & excluding current match signature
    const candidatePool = [...availableWaiters];
    if (candidatePool.length > 4) {
      // Rotate/shuffle candidates beyond #0 with random seed so repeated clicks explore fresh non-duplicate pairs
      for (let i = candidatePool.length - 1; i > 1; i--) {
        const j = 1 + Math.floor(Math.random() * i);
        [candidatePool[i], candidatePool[j]] = [candidatePool[j], candidatePool[i]];
      }
    }

    const bestMatch = extractBestMatch(candidatePool, workingIndex, now, effectiveMode, {
      seed: Math.floor(Math.random() * 0xffffffff),
      excludeMatchKeys: new Set([currentSig]),
      rules: matchRules,
    });

    if (!bestMatch) {
      return NextResponse.json(
        { ok: false, error: 'NO_ALTERNATIVE', message: 'ไม่สามารถจัดคู่ใหม่ได้ในขณะนี้' },
        { status: 409 }
      );
    }

    const baseTime = targetMatchId.startsWith('auto-')
      ? Date.now()
      : extractTimeFromId(targetMatchId);
    const newReshuffledId = `U-reshuffle-${baseTime}-${Math.floor(Math.random() * 10000)}`;

    upserts.push({
      court_name: newReshuffledId,
      p1_id: bestMatch.teams[0][0].id,
      p2_id: bestMatch.teams[0][1].id,
      p3_id: bestMatch.teams[1][0].id,
      p4_id: bestMatch.teams[1][1].id,
      is_manual: true,
    });

    // Save new rows first, then delete replaced manual preview row (prevents disappearing queues on error)
    const { error: upsertErr } = await s
      .from('manual_previews')
      .upsert(upserts, { onConflict: 'court_name' });
    if (upsertErr) throw upsertErr;

    if (!targetMatchId.startsWith('auto-')) {
      if (targetDbId) {
        await s.from('manual_previews').delete().eq('id', targetDbId);
      } else {
        await s.from('manual_previews').delete().eq('court_name', targetMatchId);
      }
    }

    invalidateStateCache();
    return NextResponse.json({
      ok: true,
      matchId: newReshuffledId,
      isDuplicate: bestMatch.isDuplicate,
      reasons: bestMatch.reasons,
      qualityTag: bestMatch.qualityTag,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Reshuffle failed';
    return NextResponse.json({ ok: false, error: message, message }, { status: 500 });
  }
}
