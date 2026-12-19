import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { startMatchSafely } from '@/lib/matchStart';
import {
  buildTodayHistoryFromLogs,
  buildTodayPlayCountMap,
  invalidateStateCache,
  isTimestampInSessionDay,
  mapWaitingRow,
  resolveNextWarmupPlayers,
  type MatchLogMini,
} from '@/lib/stateCache';
import { getBangkokDayRange, getSessionWindowBounds, isWithinPlayWindow } from '@/lib/time';
import {
  normalizeMatchMode,
  parseAutoSlotOverrides,
  parseMatchRules,
  type ManualPreviewRow,
  type MatchMode,
  type WaitingPlayer,
} from '@/lib/types';
import { sendMatchStartNotifications, type MatchPlayerSummary } from '@/lib/webpush';
import { generatePreviewQueue, type MatchHistory } from '@/utils/matchmaking';

export type AutoMatchStartedItem = {
  court: string;
  matchGroup: string;
  players: MatchPlayerSummary[];
};

export type AutoMatchRunResult = {
  ok: boolean;
  matchesStarted: number;
  startedMatches: AutoMatchStartedItem[];
  lastNextWaiting: MatchPlayerSummary[];
  reason?: string;
  reasonMessage?: string;
};

export async function runServerAutoMatch(options?: {
  force?: boolean;
  mode?: MatchMode;
  maxMatches?: number;
}): Promise<AutoMatchRunResult> {
  const s = requireSupabaseAdmin();
  const force = Boolean(options?.force);
  const { startIso: todayStartIso, endIso: todayEndIso } = getBangkokDayRange();

  const [configRes, courtsRes, queueRes, manualRes, logsRes] = await Promise.all([
    s.from('system_config').select('key, value'),
    s.from('active_courts').select('court, p1_id, p2_id, p3_id, p4_id'),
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
  if (queueRes.error) throw queueRes.error;
  if (manualRes.error) throw manualRes.error;
  if (logsRes.error) throw logsRes.error;

  const configMap = new Map<string, string>();
  for (const row of configRes.data || []) {
    configMap.set(String(row.key), String(row.value ?? ''));
  }

  const autoMatchEnabled = configMap.get('AutoMatch') === 'true';
  if (!force && !autoMatchEnabled) {
    return {
      ok: true,
      matchesStarted: 0,
      startedMatches: [],
      lastNextWaiting: [],
      reason: 'auto_match_disabled',
      reasonMessage: 'Auto Match ปิดอยู่',
    };
  }

  const enforcePlayTime = configMap.get('EnforcePlayTime') === 'true';
  const autoSessionSchedule = configMap.get('AutoSessionSchedule') !== 'false';
  const playStartTime = configMap.get('PlayStartTime') || '20:00';
  const playEndTime = configMap.get('PlayEndTime') || '22:30';
  const now = new Date();
  const bounds = getSessionWindowBounds(playStartTime, playEndTime, now);

  if (!force && enforcePlayTime && !isWithinPlayWindow(playStartTime, playEndTime, now)) {
    return {
      ok: true,
      matchesStarted: 0,
      startedMatches: [],
      lastNextWaiting: [],
      reason: 'outside_play_time',
      reasonMessage: `อยู่นอกเวลาเปิดก๊วน (${playStartTime} - ${playEndTime} น.)`,
    };
  }

  if (!force && autoSessionSchedule && bounds.valid && bounds.isAfterEnd) {
    return {
      ok: true,
      matchesStarted: 0,
      startedMatches: [],
      lastNextWaiting: [],
      reason: 'session_ended',
      reasonMessage: `หมดเวลาตีแล้ว (${playEndTime} น.) ระบบไม่จัดคิวอัตโนมัติเพิ่ม`,
    };
  }

  const allCourts = (configMap.get('Courts') || 'Court 1, Court 2')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const effectiveCourts = allCourts.length > 0 ? allCourts : ['Court 1', 'Court 2'];

  const activeCourtSet = new Set<string>();
  const activePlayerIds = new Set<string>();
  for (const row of courtsRes.data || []) {
    if (row.court) activeCourtSet.add(String(row.court));
    for (const pid of [row.p1_id, row.p2_id, row.p3_id, row.p4_id]) {
      if (pid) activePlayerIds.add(String(pid));
    }
  }

  const freeCourts = effectiveCourts.filter((c) => !activeCourtSet.has(c));
  if (freeCourts.length === 0) {
    return {
      ok: true,
      matchesStarted: 0,
      startedMatches: [],
      lastNextWaiting: [],
      reason: 'no_free_courts',
      reasonMessage: 'ไม่มีคอร์ทว่างแล้ว',
    };
  }

  const courtLimit =
    typeof options?.maxMatches === 'number' && options.maxMatches > 0
      ? Math.min(freeCourts.length, Math.floor(options.maxMatches))
      : freeCourts.length;
  const targetCourts = freeCourts.slice(0, courtLimit);

  const rawMatchMode = configMap.get('MatchMode');
  const matchMode: MatchMode = options?.mode
    ? normalizeMatchMode(options.mode)
    : normalizeMatchMode(rawMatchMode);
  const matchRules = parseMatchRules(configMap.get('MatchRules'), rawMatchMode);
  let remainingAutoOverrides = parseAutoSlotOverrides(configMap.get('AutoSlotOverrides'));

  const todayLogs = (logsRes.data || []) as MatchLogMini[];
  const todayPlayCounts = buildTodayPlayCountMap(todayLogs);
  const sessionDayStartIso = bounds.valid
    ? getBangkokDayRange(bounds.sessionDate).startIso
    : todayStartIso;
  const sessionDayStartMs = new Date(sessionDayStartIso).getTime();

  let remainingWaiting: WaitingPlayer[] = (queueRes.data || [])
    .map((r) => {
      const rec = r as Record<string, unknown>;
      const pid = String(rec.id ?? '');
      return mapWaitingRow(rec, todayPlayCounts.get(pid) ?? 0);
    })
    .filter(
      (p) =>
        !activePlayerIds.has(p.id) &&
        isTimestampInSessionDay(p.ts || p.timestamp, sessionDayStartMs)
    );

  let remainingManualRows: ManualPreviewRow[] = ((manualRes.data || []) as ManualPreviewRow[]).filter(
    (r) => !r.created_at || isTimestampInSessionDay(r.created_at, sessionDayStartMs)
  );
  const workingHistory: MatchHistory[] = buildTodayHistoryFromLogs(todayLogs);

  const startedMatches: AutoMatchStartedItem[] = [];
  let lastNextWaiting: MatchPlayerSummary[] = [];

  const maxAttempts = targetCourts.length + 2;
  let attempts = 0;

  for (const court of targetCourts) {
    if (attempts >= maxAttempts) break;
    attempts++;

    const eligibleWaitingCount = remainingWaiting.filter((p) => !p.isPaused).length;
    if (eligibleWaitingCount < 4) break;

    const previews = generatePreviewQueue(
      remainingWaiting,
      remainingManualRows,
      matchMode,
      workingHistory,
      now,
      matchRules,
      remainingAutoOverrides
    );

    // Pick first preview whose 4 players are all non-paused (protects against paused player in pinned manual preview)
    const candidate = previews.find((m) => {
      const ps = [m.teams[0][0], m.teams[0][1], m.teams[1][0], m.teams[1][1]];
      return ps.every((p) => !p.isPaused);
    });

    if (!candidate) break;

    const orderedIds = [
      candidate.teams[0][0].id,
      candidate.teams[0][1].id,
      candidate.teams[1][0].id,
      candidate.teams[1][1].id,
    ];

    const startRes = await startMatchSafely({
      playerIds: orderedIds,
      requestedCourt: court,
      manualPreviewId: candidate.isManual ? (candidate.dbId ?? null) : null,
      manualCourtName: candidate.isManual ? candidate.matchId : null,
    });

    if (!startRes.ok) {
      if (startRes.error === 'NO_COURT_AVAILABLE') {
        break;
      }
      // Another concurrent request grabbed one of these players or this manual preview
      const removeSet = new Set(orderedIds);
      remainingWaiting = remainingWaiting.filter((p) => !removeSet.has(p.id));
      if (candidate.isManual) {
        remainingManualRows = remainingManualRows.filter(
          (r) => String(r.id) !== String(candidate.dbId) && r.court_name !== candidate.matchId
        );
      }
      continue;
    }

    const players: MatchPlayerSummary[] = (startRes.players || []).map((p) => ({
      id: String(p.id),
      name: String(p.name),
    }));

    startedMatches.push({
      court: String(startRes.court || court),
      matchGroup: String(startRes.matchGroup || ''),
      players,
    });

    lastNextWaiting = (startRes.nextWaiting || []).map((p) => ({
      id: String(p.id),
      name: String(p.name),
    }));

    const usedSet = new Set(orderedIds);
    remainingWaiting = remainingWaiting.filter((p) => !usedSet.has(p.id));
    remainingManualRows = remainingManualRows.filter(
      (r) =>
        String(r.id) !== String(candidate.dbId) &&
        r.court_name !== candidate.matchId &&
        !usedSet.has(String(r.p1_id)) &&
        !usedSet.has(String(r.p2_id)) &&
        !usedSet.has(String(r.p3_id)) &&
        !usedSet.has(String(r.p4_id))
    );
    // Shift/prune remaining auto slot overrides after starting an unlocked auto match
    if (!candidate.isManual && Object.keys(remainingAutoOverrides).length > 0) {
      const shifted: typeof remainingAutoOverrides = {};
      for (const [k, ov] of Object.entries(remainingAutoOverrides)) {
        const slot = Number(k);
        if (!Number.isInteger(slot) || slot <= 0) continue;
        if (ov.ids.some((id) => usedSet.has(String(id)))) continue;
        shifted[String(slot - 1)] = ov;
      }
      remainingAutoOverrides = shifted;
    }

    workingHistory.unshift({
      t1: [orderedIds[0], orderedIds[1]],
      t2: [orderedIds[2], orderedIds[3]],
      playedAt: new Date().toISOString(),
    });
  }

  if (startedMatches.length > 0) {
    invalidateStateCache();
    lastNextWaiting = await resolveNextWarmupPlayers(lastNextWaiting);
    try {
      await sendMatchStartNotifications(startedMatches, lastNextWaiting);
    } catch (err) {
      console.error('[autoMatch] Push notification failed:', err);
    }
  }

  return {
    ok: true,
    matchesStarted: startedMatches.length,
    startedMatches,
    lastNextWaiting,
    reason: startedMatches.length === 0 ? 'insufficient_players_or_manual_mode' : undefined,
    reasonMessage:
      startedMatches.length === 0
        ? matchMode === 'manual'
          ? 'อยู่ในโหมด Manual และยังไม่มีคิวที่จัดไว้'
          : 'ผู้เล่นในคิวรอไม่ครบ 4 คน'
        : undefined,
  };
}
