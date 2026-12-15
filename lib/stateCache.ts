import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { getBangkokDayRange, isWithinPlayWindow } from '@/lib/time';
import {
  normalizeMatchMode,
  type AppState,
  type ManualPreviewRow,
  type PlayingMatch,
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

export function mapWaitingRow(row: Record<string, unknown>): WaitingPlayer {
  const rawName = String(row.name ?? '');
  const isPaused = Boolean(row.is_paused) || rawName.includes('(พัก)');
  const playCount = Number(row.play_count ?? 0);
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

export function mapPlayingRow(row: Record<string, unknown>): PlayingMatch {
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
    startTime: String(row.start_time ?? new Date().toISOString()),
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

export async function fetchFreshPublicState(): Promise<PublicAppState> {
  const s = requireSupabaseAdmin();
  const { startIso: todayStartIso } = getBangkokDayRange();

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
      .order('ts', { ascending: false })
      .limit(600),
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
  const matchMode = normalizeMatchMode(getConfig('MatchMode'));
  const enforcePlayTime = getConfig('EnforcePlayTime') === 'true';

  const now = new Date();
  const isWithinPlayTime = isWithinPlayWindow(playStartTime, playEndTime, now);

  const logs = (logsRes.data || []) as MatchLogMini[];
  const durations = logs
    .map((l) => Number(l.duration ?? 0))
    .filter((d) => Number.isFinite(d) && d > 0);

  let avgMatchDuration = 15;
  if (durations.length > 0) {
    const sum = durations.reduce((acc, d) => acc + d, 0);
    avgMatchDuration = Math.max(5, Math.min(45, Math.round(sum / durations.length)));
  }

  const waiting = (waitingRes.data || []).map((r) => mapWaitingRow(r as Record<string, unknown>));
  const pending = (pendingRes.data || []).map((r) => mapWaitingRow(r as Record<string, unknown>));
  const playing = (playingRes.data || []).map((r) => mapPlayingRow(r as Record<string, unknown>));
  const manualRows = (manualRes.data || []) as ManualPreviewRow[];

  const todayHistory = buildTodayHistoryFromLogs(logs);
  const previewQueue = generatePreviewQueue(waiting, manualRows, matchMode, todayHistory, now);
  const manualPreviews = previewQueue.filter((m) => m.isManual);

  return {
    courtNames: effectiveCourtNames,
    announcement: getConfig('Announcement') || '',
    autoMatch: getConfig('AutoMatch') === 'true',
    globalShowPreview: getConfig('GlobalShowPreview') !== 'false',
    enableNotify: getConfig('EnableNotify') !== 'false',
    autoApprove: getConfig('AutoApprove') === 'true',
    enforcePlayTime,
    isWithinPlayTime,
    playStartTime,
    playEndTime,
    matchMode,
    courtCount: effectiveCourtNames.length,
    avgMatchDuration,
    waiting,
    pending,
    playing,
    previewQueue,
    manualPreviews,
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
