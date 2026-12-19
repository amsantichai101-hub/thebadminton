import { parseScheduledCourts, runSessionAutomationTick } from '@/lib/sessionScheduler';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import {
  formatBangkokMinuteKey,
  getBangkokDayRange,
  getSessionWindowBounds,
  isWithinPlayWindow,
} from '@/lib/time';
import {
  normalizeMatchMode,
  parseAutoSlotOverrides,
  parseMatchRules,
  type AppState,
  type ManualPreviewRow,
  type PlayerMood,
  type PlayingMatch,
  type PreviewMatch,
  type WaitingPlayer,
} from '@/lib/types';
import { generatePreviewQueue, type MatchHistory } from '@/utils/matchmaking';

const CACHE_TTL_MS = 1500;

type PublicAppState = Omit<AppState, 'isAdmin'>;

let cachedState: PublicAppState | null = null;
let cachedAt = 0;
let inFlightPromise: Promise<PublicAppState> | null = null;
let cacheGeneration = 0;

export function invalidateStateCache(): void {
  cacheGeneration++;
  cachedState = null;
  cachedAt = 0;
  inFlightPromise = null;
}

export function mapWaitingRow(
  row: Record<string, unknown>,
  todayPlayCountOverride?: number
): WaitingPlayer {
  const rawName = String(row.name ?? '');
  const isPaused = Boolean(row.is_paused) || rawName.includes('(พัก)');
  const playCount =
    todayPlayCountOverride !== undefined
      ? Math.max(0, todayPlayCountOverride)
      : Math.max(0, Number(row.play_count ?? 0) || 0);
  const ts = String(row.ts ?? row.timestamp ?? new Date().toISOString());

  return {
    id: String(row.id ?? ''),
    name: rawName,
    skill: Number(row.skill ?? 2),
    timestamp: ts,
    ts,
    type: row.type === 'Guest' ? 'Guest' : 'Emp',
    playCount,
    play_count: playCount,
    isPaused,
    is_paused: isPaused,
  };
}

export function mapPlayingRow(row: Record<string, unknown>, nowMs: number = Date.now()): PlayingMatch {
  const startTime = String(row.start_time ?? new Date().toISOString());
  const startMs = new Date(startTime).getTime();
  return {
    court: String(row.court ?? ''),
    p1Id: String(row.p1_id ?? ''),
    p1Name: String(row.p1_name ?? ''),
    p1Skill: Number(row.p1_skill ?? 0),
    p2Id: String(row.p2_id ?? ''),
    p2Name: String(row.p2_name ?? ''),
    p2Skill: Number(row.p2_skill ?? 0),
    p3Id: String(row.p3_id ?? ''),
    p3Name: String(row.p3_name ?? ''),
    p3Skill: Number(row.p3_skill ?? 0),
    p4Id: String(row.p4_id ?? ''),
    p4Name: String(row.p4_name ?? ''),
    p4Skill: Number(row.p4_skill ?? 0),
    startTime,
    isWaitingForStart: Number.isFinite(startMs) && startMs > nowMs,
  };
}

export type MatchLogMini = {
  id?: number;
  action?: string | null;
  court?: string | null;
  player_id?: string | null;
  match_group?: string | null;
  duration?: number | null;
  ts?: string | null;
};

/**
 * Counts completed games TODAY per player strictly from today's match_logs (`End Match` / จบแมตช์).
 */
export function isTimestampInSessionDay(
  ts: string | undefined | null,
  sessionDayStartMs: number
): boolean {
  if (!ts) return false;
  const ms = new Date(ts).getTime();
  if (!Number.isFinite(ms)) return false;
  return ms >= sessionDayStartMs;
}

export const DEFAULT_MATCH_DURATION_MINUTES = 20;

/**
 * Computes a realistic daily average match duration (~20 min baseline) from today's End Match logs.
 * Deduplicates 4-player rows into unique chronological matches and discounts early-session
 * warm-up / knock-up ("น็อคลูก") matches so they don't skew wait-time estimates all night.
 */
export function estimateDailyAvgMatchDuration(logs: MatchLogMini[]): number {
  const matchMap = new Map<string, { duration: number; tsMs: number }>();

  for (const log of logs) {
    const action = String(log.action ?? '').toLowerCase();
    if (!action.includes('end') && !action.includes('finish') && !action.includes('จบ')) {
      continue;
    }
    const dur = Number(log.duration ?? 0);
    if (!Number.isFinite(dur) || dur < 5 || dur > 60) continue;

    const tsStr = String(log.ts ?? '');
    const tsMs = tsStr ? new Date(tsStr).getTime() : 0;
    const key = log.match_group
      ? String(log.match_group)
      : `${String(log.court ?? '')}_${formatBangkokMinuteKey(tsStr || new Date())}`;

    if (!matchMap.has(key)) {
      matchMap.set(key, { duration: dur, tsMs: Number.isFinite(tsMs) ? tsMs : 0 });
    }
  }

  const ordered = Array.from(matchMap.values()).sort((a, b) => a.tsMs - b.tsMs);
  const n = ordered.length;

  if (n === 0) return DEFAULT_MATCH_DURATION_MINUTES;

  // Early 1-2 matches often include warm-up / knock-up time -> shrink gently toward 20-min baseline
  if (n <= 2) {
    const sum = ordered.reduce((acc, m) => acc + m.duration, 0);
    const blended = (DEFAULT_MATCH_DURATION_MINUTES * 2 + sum) / (2 + n);
    return Math.max(10, Math.min(35, Math.round(blended)));
  }

  // 3+ matches: discount initial knock-up outliers (first 2 matches > 22m) and emphasize recent pace
  let weightedSum = 0;
  let weightTotal = 0;
  for (let idx = 0; idx < n; idx++) {
    const dur = ordered[idx].duration;
    let weight = 1.0;
    if (idx < 2 && dur > 22) {
      weight = 0.35; // Initial knock-up / warm-up match
    } else if (idx >= n - 3) {
      weight = 1.25; // Recent steady-state pace
    }
    weightedSum += dur * weight;
    weightTotal += weight;
  }

  const avg = weightTotal > 0 ? weightedSum / weightTotal : DEFAULT_MATCH_DURATION_MINUTES;
  return Math.max(10, Math.min(40, Math.round(avg)));
}

export function buildTodayPlayCountMap(logs: MatchLogMini[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const log of logs) {
    const pid = String(log.player_id ?? '').trim();
    if (!pid) continue;
    const action = String(log.action ?? '').toLowerCase();
    if (action.includes('end') || action.includes('finish') || action.includes('จบ')) {
      counts.set(pid, (counts.get(pid) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Reconstructs today's MatchHistory[] from match_logs rows grouped by match_group UUID.
 * Preserves slot ordering (p1, p2 vs p3, p4) using ascending log id.
 */
export function buildTodayHistoryFromLogs(logs: MatchLogMini[]): MatchHistory[] {
  const groups = new Map<string, { entries: Array<{ id: number; playerId: string }>; ts: string }>();

  for (const log of logs) {
    if (!log.match_group || !log.player_id) continue;
    const action = String(log.action ?? '').toLowerCase();
    if (!action.includes('start') && !action.includes('ลงสนาม')) continue;

    const existing = groups.get(log.match_group);
    const entry = { id: Number(log.id ?? 0), playerId: String(log.player_id) };
    if (existing) {
      existing.entries.push(entry);
    } else {
      groups.set(log.match_group, {
        entries: [entry],
        ts: String(log.ts ?? new Date().toISOString()),
      });
    }
  }

  const history: MatchHistory[] = [];
  for (const group of groups.values()) {
    group.entries.sort((a, b) => a.id - b.id);
    const uniqueIds: string[] = [];
    for (const e of group.entries) {
      if (!uniqueIds.includes(e.playerId)) {
        uniqueIds.push(e.playerId);
      }
    }
    if (uniqueIds.length >= 4) {
      history.push({
        t1: [uniqueIds[0], uniqueIds[1]],
        t2: [uniqueIds[2], uniqueIds[3]],
        playedAt: group.ts,
      });
    }
  }

  return history;
}

export function parsePlayerMoods(raw?: string | null): Record<string, PlayerMood> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, PlayerMood> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      const id = String(key || '').trim();
      if (!id || !val || typeof val !== 'object' || Array.isArray(val)) continue;
      const rec = val as Record<string, unknown>;
      const emoji = typeof rec.emoji === 'string' ? rec.emoji.trim() : '';
      if (!emoji) continue;
      const entry: PlayerMood = { emoji };
      if (typeof rec.label === 'string' && rec.label.trim()) {
        entry.label = rec.label.trim();
      }
      if (typeof rec.updatedAt === 'string' && rec.updatedAt.trim()) {
        entry.updatedAt = rec.updatedAt.trim();
      }
      out[id] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

export function extractPlayersFromPreviewMatch(
  match?: PreviewMatch | null
): Array<{ id: string; name: string }> {
  if (!match) return [];
  const players = [
    match.teams[0][0],
    match.teams[0][1],
    match.teams[1][0],
    match.teams[1][1],
  ];
  return players
    .filter((p) => Boolean(p?.id) && !p.isPaused)
    .map((p) => ({ id: String(p.id), name: String(p.name) }));
}

export async function resolveNextWarmupPlayers(
  fallback: Array<{ id: string; name: string }> = []
): Promise<Array<{ id: string; name: string }>> {
  try {
    const fresh = await fetchFreshPublicState({ skipAutomationTick: true });
    const firstEligible = fresh.previewQueue.find((m) => {
      const ps = [m.teams[0][0], m.teams[0][1], m.teams[1][0], m.teams[1][1]];
      return ps.every((p) => Boolean(p?.id) && !p.isPaused);
    });
    const q1 = extractPlayersFromPreviewMatch(firstEligible);
    if (q1.length > 0) {
      return q1;
    }
  } catch (err) {
    console.error('[stateCache] resolveNextWarmupPlayers fallback:', err);
  }
  return fallback;
}

export async function fetchFreshPublicState(options?: {
  skipAutomationTick?: boolean;
}): Promise<PublicAppState> {
  if (!options?.skipAutomationTick) {
    try {
      await runSessionAutomationTick();
    } catch (tickErr) {
      console.error('[stateCache] runSessionAutomationTick warning:', tickErr);
    }
  }

  const s = requireSupabaseAdmin();
  const { startIso: todayStartIso, endIso: todayEndIso } = getBangkokDayRange();

  const [configRes, waitingRes, pendingRes, playingRes, manualRes, logsRes] = await Promise.all([
    s.from('system_config').select('key, value'),
    s
      .from('player_queue')
      .select('id, name, skill, ts, type, play_count, is_paused')
      .order('ts', { ascending: true })
      .order('id', { ascending: true }),
    s
      .from('pending_queue')
      .select('id, name, skill, ts, type, play_count')
      .order('ts', { ascending: true })
      .order('id', { ascending: true }),
    s.from('active_courts').select('*').order('start_time', { ascending: true }),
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
      .limit(3000),
  ]);

  if (configRes.error) throw configRes.error;
  if (waitingRes.error) throw waitingRes.error;
  if (pendingRes.error) throw pendingRes.error;
  if (playingRes.error) throw playingRes.error;
  if (manualRes.error) throw manualRes.error;
  if (logsRes.error) throw logsRes.error;

  const configMap = new Map<string, string>();
  for (const row of configRes.data || []) {
    configMap.set(String(row.key), String(row.value ?? ''));
  }

  const getConfig = (key: string) => configMap.get(key);

  const courtNames = (getConfig('Courts') || 'Court 1, Court 2')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  const effectiveCourtNames = courtNames.length > 0 ? courtNames : ['Court 1', 'Court 2'];
  const playStartTime = getConfig('PlayStartTime') || '20:00';
  const playEndTime = getConfig('PlayEndTime') || '22:30';
  const rawMatchMode = getConfig('MatchMode');
  const matchMode = normalizeMatchMode(rawMatchMode);
  const matchRules = parseMatchRules(getConfig('MatchRules'), rawMatchMode);
  const autoSlotOverrides = parseAutoSlotOverrides(getConfig('AutoSlotOverrides'));
  const enforcePlayTime = getConfig('EnforcePlayTime') === 'true';
  const autoSessionSchedule = getConfig('AutoSessionSchedule') !== 'false';
  const allowPlayerFinish = getConfig('AllowPlayerFinish') === 'true';
  const requirePwaInstall = getConfig('RequirePwaInstall') !== 'false';
  const checkoutReminderEnabled = getConfig('CheckoutReminderEnabled') === 'true';
  const checkoutReminderLastSentAt = getConfig('CheckoutReminderLastSentAt') || null;
  const lastAutoEndAt = getConfig('LastAutoEndAt') || null;
  const scheduledCourts = parseScheduledCourts(getConfig('ScheduledCourts'));

  const now = new Date();
  const nowMs = now.getTime();
  const bounds = getSessionWindowBounds(playStartTime, playEndTime, now);
  const isWithinPlayTime = isWithinPlayWindow(playStartTime, playEndTime, now);

  const logs = (logsRes.data || []) as MatchLogMini[];
  const avgMatchDuration = estimateDailyAvgMatchDuration(logs);

  // Strictly count today's completed games per player from today's match_logs
  const todayPlayCounts = buildTodayPlayCountMap(logs);

  const playing = (playingRes.data || []).map((r) =>
    mapPlayingRow(r as Record<string, unknown>, nowMs)
  );
  const activePlayerIds = new Set<string>();
  for (const m of playing) {
    if (m.p1Id) activePlayerIds.add(m.p1Id);
    if (m.p2Id) activePlayerIds.add(m.p2Id);
    if (m.p3Id) activePlayerIds.add(m.p3Id);
    if (m.p4Id) activePlayerIds.add(m.p4Id);
  }

  const waiting = (waitingRes.data || [])
    .map((r) => {
      const rec = r as Record<string, unknown>;
      const pid = String(rec.id ?? '');
      return mapWaitingRow(rec, todayPlayCounts.get(pid) ?? 0);
    })
    .filter((p) => Boolean(p.id) && !activePlayerIds.has(p.id));

  const pending = (pendingRes.data || []).map((r) => {
    const rec = r as Record<string, unknown>;
    const pid = String(rec.id ?? '');
    return mapWaitingRow(rec, todayPlayCounts.get(pid) ?? 0);
  });

  const manualRows = (manualRes.data || []) as ManualPreviewRow[];

  const sessionDayStartIso = bounds.valid
    ? getBangkokDayRange(bounds.sessionDate).startIso
    : todayStartIso;
  const sessionDayStartMs = new Date(sessionDayStartIso).getTime();

  // Matchmaking strictly counts only queue entries from the current session day (today in Bangkok time)
  const todayWaitingForMatch = waiting.filter((p) =>
    isTimestampInSessionDay(p.ts || p.timestamp, sessionDayStartMs)
  );
  const todayManualRows = manualRows.filter(
    (r) => !r.created_at || isTimestampInSessionDay(r.created_at, sessionDayStartMs)
  );

  const todayHistory = buildTodayHistoryFromLogs(logs);
  const previewQueue = generatePreviewQueue(
    todayWaitingForMatch,
    todayManualRows,
    matchMode,
    todayHistory,
    now,
    matchRules,
    autoSlotOverrides
  );
  const manualPreviews = previewQueue.filter((m) => m.isManual);

  const presentPlayerIds = new Set<string>(activePlayerIds);
  for (const p of waiting) {
    if (p.id) presentPlayerIds.add(p.id);
  }
  for (const p of pending) {
    if (p.id) presentPlayerIds.add(p.id);
  }

  const allMoods = parsePlayerMoods(getConfig('PlayerMoods'));
  const playerMoods: Record<string, PlayerMood> = {};
  for (const [pid, mood] of Object.entries(allMoods)) {
    if (presentPlayerIds.has(pid)) {
      playerMoods[pid] = mood;
    }
  }

  return {
    courtNames: effectiveCourtNames,
    scheduledCourts,
    announcement: getConfig('Announcement') || '',
    showAnnouncement: getConfig('ShowAnnouncement') !== 'false',
    autoMatch: getConfig('AutoMatch') === 'true',
    globalShowPreview: getConfig('GlobalShowPreview') !== 'false',
    enableNotify: getConfig('EnableNotify') !== 'false',
    autoApprove: getConfig('AutoApprove') === 'true',
    enforcePlayTime,
    autoSessionSchedule,
    allowPlayerFinish,
    requirePwaInstall,
    checkoutReminderEnabled,
    checkoutReminderLastSentAt,
    lastAutoEndAt,
    isWithinPlayTime,
    isBeforePlayStart: bounds.valid && bounds.isBeforeStart,
    isAfterPlayEnd: bounds.valid && bounds.isAfterEnd,
    playStartTime,
    playEndTime,
    sessionStartIso: bounds.valid ? bounds.sessionStartIso : null,
    sessionEndIso: bounds.valid ? bounds.sessionEndIso : null,
    matchMode,
    matchRules,
    courtCount: effectiveCourtNames.length,
    avgMatchDuration,
    waiting,
    pending,
    playing,
    previewQueue,
    manualPreviews,
    playerMoods,
    serverTime: now.toISOString(),
  };
}

/**
 * Returns public AppState with a 1,500ms micro-cache + in-flight request coalescing.
 * Callers MUST attach per-request `isAdmin` on top of the returned object.
 */
export async function getCachedPublicState(): Promise<PublicAppState> {
  const now = Date.now();
  if (cachedState && now - cachedAt < CACHE_TTL_MS) {
    return cachedState;
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  const genAtStart = cacheGeneration;
  const promise = fetchFreshPublicState()
    .then((fresh) => {
      if (cacheGeneration === genAtStart) {
        cachedState = fresh;
        cachedAt = Date.now();
      }
      return fresh;
    })
    .finally(() => {
      if (inFlightPromise === promise) {
        inFlightPromise = null;
      }
    });

  inFlightPromise = promise;
  return promise;
}
