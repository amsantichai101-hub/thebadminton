import { getBangkokDateStr, getBangkokDayRange } from '@/lib/time';
import {
  DEFAULT_MATCH_RULES,
  normalizeMatchMode,
  type AutoSlotOverridesMap,
  type ManualPreviewRow,
  type MatchMode,
  type MatchRules,
  type PreviewMatch,
  type WaitingPlayer,
} from '@/lib/types';

export type Player = {
  id: string;
  name: string;
  skill: number;
  timestamp?: string;
  ts?: string;
  type?: 'Emp' | 'Guest' | string;
  playCount?: number;
  play_count?: number;
  isPaused?: boolean;
  is_paused?: boolean;
};

export type MatchHistory = {
  t1: string[];
  t2: string[];
  playedAt?: string;
  created_at?: string;
  timestamp?: string;
};

export type HistoryIndex = {
  teamSet: Set<string>;
  teamCount: Map<string, number>;
  opponentCount: Map<string, number>;
  foursomeSet: Set<string>;
  exactMatchSet: Set<string>;
  pairMeetCount: Map<string, number>;
  lastMatchPeers: Map<string, Set<string>>;
  lastPartner: Map<string, string>;
  matchCount: number;
};

export type ExtractedMatch<T extends Player = Player> = {
  players: [T, T, T, T];
  teams: [[T, T], [T, T]];
  diff: number;
  indices: [number, number, number, number];
  isDuplicate: boolean;
  reasons: string[];
  qualityTag?: string;
};

export type ExtractMatchOptions = {
  seed?: number;
  excludeMatchKeys?: Set<string>;
  rules?: MatchRules;
};

const COMBOS: ReadonlyArray<readonly [[number, number], [number, number]]> = [
  [[0, 1], [2, 3]],
  [[0, 2], [1, 3]],
  [[0, 3], [1, 2]],
];

export function normalizeIds(ids: unknown[]): string[] {
  if (!ids) return [];
  return [...ids].map(String).sort();
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function foursomeKey(a: string, b: string, c: string, d: string): string {
  const arr = [a, b, c, d].sort();
  return `${arr[0]}|${arr[1]}|${arr[2]}|${arr[3]}`;
}

export function exactMatchKey(t1Key: string, t2Key: string): string {
  return t1Key < t2Key ? `${t1Key}::${t2Key}` : `${t2Key}::${t1Key}`;
}

export function buildMatchSignature(
  t1: readonly [string, string],
  t2: readonly [string, string]
): string {
  return exactMatchKey(pairKey(String(t1[0]), String(t1[1])), pairKey(String(t2[0]), String(t2[1])));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function isPlayerPaused(p: Player): boolean {
  return Boolean(p.isPaused || p.is_paused || (p.name && p.name.includes('(พัก)')));
}

function toWaitingPlayer(p: Player): WaitingPlayer {
  const ts = String(p.timestamp ?? p.ts ?? '');
  const playCount = Math.max(0, Number(p.playCount ?? p.play_count ?? 0) || 0);
  const paused = isPlayerPaused(p);
  return {
    id: String(p.id),
    name: String(p.name),
    skill: Number(p.skill ?? 2),
    timestamp: ts,
    ts,
    type: p.type === 'Guest' ? 'Guest' : 'Emp',
    playCount,
    play_count: playCount,
    isPaused: paused,
    is_paused: paused,
  };
}

/**
 * Strictly checks whether a timestamp falls on targetDayStr in Asia/Bangkok timezone.
 * Missing or invalid timestamps return FALSE so past/corrupt history never leaks into today.
 */
function isSameBangkokDayStrict(dateStr: string | undefined, targetDayStr: string): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  return getBangkokDateStr(d) === targetDayStr;
}

export function createEmptyHistoryIndex(): HistoryIndex {
  return {
    teamSet: new Set<string>(),
    teamCount: new Map<string, number>(),
    opponentCount: new Map<string, number>(),
    foursomeSet: new Set<string>(),
    exactMatchSet: new Set<string>(),
    pairMeetCount: new Map<string, number>(),
    lastMatchPeers: new Map<string, Set<string>>(),
    lastPartner: new Map<string, string>(),
    matchCount: 0,
  };
}

export function cloneHistoryIndex(index: HistoryIndex): HistoryIndex {
  const lastMatchPeers = new Map<string, Set<string>>();
  for (const [k, v] of index.lastMatchPeers.entries()) {
    lastMatchPeers.set(k, new Set(v));
  }
  return {
    teamSet: new Set(index.teamSet),
    teamCount: new Map(index.teamCount),
    opponentCount: new Map(index.opponentCount),
    foursomeSet: new Set(index.foursomeSet),
    exactMatchSet: new Set(index.exactMatchSet),
    pairMeetCount: new Map(index.pairMeetCount),
    lastMatchPeers,
    lastPartner: new Map(index.lastPartner),
    matchCount: index.matchCount,
  };
}

export function addMatchToHistoryIndex(
  index: HistoryIndex,
  t1Ids: readonly [string, string],
  t2Ids: readonly [string, string]
): void {
  const a = String(t1Ids[0]);
  const b = String(t1Ids[1]);
  const c = String(t2Ids[0]);
  const d = String(t2Ids[1]);
  if (!a || !b || !c || !d) return;

  const t1Key = pairKey(a, b);
  const t2Key = pairKey(c, d);

  index.teamSet.add(t1Key);
  index.teamSet.add(t2Key);
  index.teamCount.set(t1Key, (index.teamCount.get(t1Key) ?? 0) + 1);
  index.teamCount.set(t2Key, (index.teamCount.get(t2Key) ?? 0) + 1);

  index.foursomeSet.add(foursomeKey(a, b, c, d));
  index.exactMatchSet.add(exactMatchKey(t1Key, t2Key));

  const oppPairs: Array<[string, string]> = [
    [a, c],
    [a, d],
    [b, c],
    [b, d],
  ];
  for (const [x, y] of oppPairs) {
    const pk = pairKey(x, y);
    index.opponentCount.set(pk, (index.opponentCount.get(pk) ?? 0) + 1);
  }

  const allPairs: Array<[string, string]> = [
    [a, b],
    [c, d],
    ...oppPairs,
  ];
  for (const [x, y] of allPairs) {
    const pk = pairKey(x, y);
    index.pairMeetCount.set(pk, (index.pairMeetCount.get(pk) ?? 0) + 1);
  }

  // Record latest match peers & partner for recency-aware consecutive anti-repeat
  index.lastMatchPeers.set(a, new Set([b, c, d]));
  index.lastMatchPeers.set(b, new Set([a, c, d]));
  index.lastMatchPeers.set(c, new Set([a, b, d]));
  index.lastMatchPeers.set(d, new Set([a, b, c]));
  index.lastPartner.set(a, b);
  index.lastPartner.set(b, a);
  index.lastPartner.set(c, d);
  index.lastPartner.set(d, c);

  index.matchCount++;
}

/**
 * Precomputes O(1) lookup structures strictly for TODAY's history in Asia/Bangkok timezone.
 * Processes chronologically (oldest -> newest) so `lastMatchPeers` & `lastPartner` accurately
 * reflect each player's most recent game today.
 */
export function buildHistoryIndex(
  history: MatchHistory[] = [],
  targetDate: Date = new Date(),
  limit = 500
): HistoryIndex {
  const index = createEmptyHistoryIndex();
  if (!history || history.length === 0) return index;

  const targetDayStr = getBangkokDateStr(targetDate);
  const todayEntries = history.filter((h) => {
    if (!h?.t1 || !h?.t2 || h.t1.length < 2 || h.t2.length < 2) return false;
    const dateStr = h.playedAt || h.created_at || h.timestamp;
    return isSameBangkokDayStrict(dateStr, targetDayStr);
  });

  // Sort chronologically (oldest first) so latest match overwrites lastMatchPeers/lastPartner
  const chronological = [...todayEntries].sort((a, b) => {
    const ta = new Date(a.playedAt || a.created_at || a.timestamp || 0).getTime();
    const tb = new Date(b.playedAt || b.created_at || b.timestamp || 0).getTime();
    return ta - tb;
  });

  const sliced =
    chronological.length > limit ? chronological.slice(chronological.length - limit) : chronological;

  for (const h of sliced) {
    addMatchToHistoryIndex(
      index,
      [String(h.t1[0]), String(h.t1[1])],
      [String(h.t2[0]), String(h.t2[1])]
    );
  }

  return index;
}

function isBlockedInIndex(
  a: string,
  b: string,
  c: string,
  d: string,
  index: HistoryIndex
): boolean {
  if (index.matchCount === 0) return false;
  const t1Key = pairKey(a, b);
  const t2Key = pairKey(c, d);
  if (index.teamSet.has(t1Key) || index.teamSet.has(t2Key)) return true;
  if (index.foursomeSet.has(foursomeKey(a, b, c, d))) return true;
  if (index.exactMatchSet.has(exactMatchKey(t1Key, t2Key))) return true;
  return false;
}

function computeRecencyPenalty(a: string, b: string, c: string, d: string, index: HistoryIndex): number {
  if (index.matchCount === 0) return 0;
  let penalty = 0;

  // Back-to-back same partner (even in relaxed pass, strongly avoid)
  if (index.lastPartner.get(a) === b || index.lastPartner.get(b) === a) penalty += 3500;
  if (index.lastPartner.get(c) === d || index.lastPartner.get(d) === c) penalty += 3500;

  // Count how many peers in this match were in each player's very last game today
  const group = [a, b, c, d];
  for (let x = 0; x < 4; x++) {
    const peers = index.lastMatchPeers.get(group[x]);
    if (!peers) continue;
    let overlap = 0;
    for (let y = 0; y < 4; y++) {
      if (x !== y && peers.has(group[y])) overlap++;
    }
    if (overlap >= 3) penalty += 1800;
    else if (overlap === 2) penalty += 450;
    else if (overlap === 1) penalty += 90;
  }

  return penalty;
}

function computePenaltyFromIndex(
  a: string,
  b: string,
  c: string,
  d: string,
  index: HistoryIndex,
  extraRemixWeight = 1
): number {
  if (index.matchCount === 0) return 0;

  let penalty = 0;
  const t1Key = pairKey(a, b);
  const t2Key = pairKey(c, d);

  if (index.exactMatchSet.has(exactMatchKey(t1Key, t2Key))) penalty += 40000;

  const t1Times = index.teamCount.get(t1Key) ?? 0;
  const t2Times = index.teamCount.get(t2Key) ?? 0;
  if (t1Times > 0) penalty += 18000 * t1Times;
  if (t2Times > 0) penalty += 18000 * t2Times;

  if (index.foursomeSet.has(foursomeKey(a, b, c, d))) penalty += 7000;

  const oppRepeat =
    (index.opponentCount.get(pairKey(a, c)) ?? 0) +
    (index.opponentCount.get(pairKey(a, d)) ?? 0) +
    (index.opponentCount.get(pairKey(b, c)) ?? 0) +
    (index.opponentCount.get(pairKey(b, d)) ?? 0);

  const pairCounts =
    (index.pairMeetCount.get(t1Key) ?? 0) +
    (index.pairMeetCount.get(t2Key) ?? 0) +
    (index.pairMeetCount.get(pairKey(a, c)) ?? 0) +
    (index.pairMeetCount.get(pairKey(a, d)) ?? 0) +
    (index.pairMeetCount.get(pairKey(b, c)) ?? 0) +
    (index.pairMeetCount.get(pairKey(b, d)) ?? 0);

  penalty += oppRepeat * 260 * extraRemixWeight + pairCounts * 160 * extraRemixWeight;
  penalty += computeRecencyPenalty(a, b, c, d, index) * extraRemixWeight;
  return penalty;
}

export function getDuplicateReasonsFromIndex(
  t1: readonly [Player | string, Player | string],
  t2: readonly [Player | string, Player | string],
  index: HistoryIndex
): string[] {
  if (index.matchCount === 0) return [];

  const getId = (p: Player | string) => (typeof p === 'object' && p !== null ? String(p.id) : String(p));
  const getName = (p: Player | string) =>
    typeof p === 'object' && p !== null && 'name' in p ? String(p.name) : 'ผู้เล่น';

  const a = getId(t1[0]);
  const b = getId(t1[1]);
  const c = getId(t2[0]);
  const d = getId(t2[1]);

  const t1Key = pairKey(a, b);
  const t2Key = pairKey(c, d);
  const reasons: string[] = [];

  if (index.exactMatchSet.has(exactMatchKey(t1Key, t2Key))) {
    reasons.push('ซ้ำแบบ 4 คนเดิมเป๊ะวันนี้ (ทีมเดิมเจอทีมเดิม)');
    return reasons;
  }

  if (index.teamSet.has(t1Key)) {
    reasons.push(`ซ้ำคู่เดิมวันนี้ (${getName(t1[0])} คู่ ${getName(t1[1])})`);
  }
  if (index.teamSet.has(t2Key)) {
    reasons.push(`ซ้ำคู่เดิมวันนี้ (${getName(t2[0])} คู่ ${getName(t2[1])})`);
  }
  if (reasons.length === 0 && index.foursomeSet.has(foursomeKey(a, b, c, d))) {
    reasons.push('ซ้ำกลุ่ม 4 คนเดิมวันนี้ (แค่สลับคู่)');
  }

  return reasons;
}

export function getDuplicateReasons(
  t1: Array<Player | string>,
  t2: Array<Player | string>,
  history: MatchHistory[],
  targetDate: Date = new Date()
): string[] {
  if (!t1 || !t2 || t1.length < 2 || t2.length < 2 || !history?.length) return [];
  const index = buildHistoryIndex(history, targetDate);
  return getDuplicateReasonsFromIndex([t1[0], t1[1]], [t2[0], t2[1]], index);
}

/**
 * Deterministic fast PRNG (Mulberry32) so seeded Fisher-Yates shuffles stay consistent
 * between /api/state previews and lib/autoMatch execution for the exact same queue snapshot.
 */
function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYatesShuffle<T>(arr: T[], rand: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function deriveQualityTag(
  mode: MatchMode,
  rules: MatchRules,
  diff: number,
  spread: number,
  isDuplicate: boolean,
  mixedZoneFallback = false
): string {
  if (isDuplicate) return 'ซ้ำวันนี้';
  if (mixedZoneFallback) return 'คละโซน (โซนไม่ครบ 4)';
  if (rules.splitSkillZones) return 'แยกโซนฝีมือ';
  if (rules.strictSkillDiff1 && mode !== 'skill-gap' && spread <= 1) return 'ระดับห่าง ≤ 1';
  if (rules.freshPeers) return 'สลับหน้าใหม่';
  if (mode === 'similar-skill') return spread <= 1 ? 'ฝีมือใกล้กัน' : 'จัดใกล้สุด';
  if (mode === 'skill-gap') return diff <= 0.5 ? 'พี่เลี้ยงสมดุล' : 'คละมือ';
  if (mode === 'random') return rules.noRepeatToday ? 'สุ่มไม่ซ้ำ' : 'สุ่มอิสระ';
  if (diff === 0) return 'สมดุลเป๊ะ';
  if (diff <= 0.5) return 'สมดุลมาก';
  if (diff <= 1) return 'สมดุลดี';
  return 'คิวอัตโนมัติ';
}

/** Skill-zone grouping: Beginner (Lv 1–2.5) vs Intermediate/Advanced (Lv 3–5). */
function getSkillZone(skill: number): 'beginner' | 'advanced' {
  return Number(skill) <= 2.5 ? 'beginner' : 'advanced';
}

function hasOneSkillZone<T extends Player>(players: readonly T[]): boolean {
  if (players.length === 0) return true;
  const zone = getSkillZone(Number(players[0].skill));
  return players.every((player) => getSkillZone(Number(player.skill)) === zone);
}

/**
 * Selects a pure single-zone subset when `rules.splitSkillZones` is active and at least one zone
 * has >= 4 waiting players (respecting earliest waiting zone first).
 * If NO zone has >= 4 players, gracefully relaxes to the full pool so the court never deadlocks.
 */
function selectZonePool<T extends Player>(
  queue: T[],
  rules: MatchRules
): { pool: T[]; sourceIndices: number[] | null; mixedZoneFallback: boolean } {
  if (!rules.splitSkillZones) {
    return { pool: queue, sourceIndices: null, mixedZoneFallback: false };
  }

  const zoneOrder: Array<'beginner' | 'advanced'> = [];
  const zoneIndices = new Map<'beginner' | 'advanced', number[]>();
  queue.forEach((player, idx) => {
    const z = getSkillZone(Number(player.skill));
    if (!zoneIndices.has(z)) {
      zoneOrder.push(z);
      zoneIndices.set(z, []);
    }
    zoneIndices.get(z)!.push(idx);
  });

  // Earliest waiting player's zone goes first if it has >= 4 players
  for (const z of zoneOrder) {
    const indices = zoneIndices.get(z) || [];
    if (indices.length >= 4) {
      const sliced = indices.slice(0, 20);
      return {
        pool: sliced.map((idx) => queue[idx]),
        sourceIndices: sliced,
        mixedZoneFallback: false,
      };
    }
  }

  // No single zone has 4 players -> gracefully relax so courts don't stall
  return { pool: queue, sourceIndices: null, mixedZoneFallback: true };
}

export function balanceTeams<T extends Player>(
  players: T[],
  history: MatchHistory[] | HistoryIndex = [],
  targetDate: Date = new Date()
): {
  diff: number;
  teams: T[];
  isDuplicate: boolean;
  reasons: string[];
} {
  if (players.length < 4) {
    return { diff: 0, teams: players, isDuplicate: false, reasons: [] };
  }

  const index = Array.isArray(history) ? buildHistoryIndex(history, targetDate) : history;

  let bestScore = Number.POSITIVE_INFINITY;
  let bestOrder: [T, T, T, T] = [players[0], players[1], players[2], players[3]];
  let bestDiff = 0;

  for (const strict of [true, false]) {
    for (const [c1, c2] of COMBOS) {
      const p0 = players[c1[0]];
      const p1 = players[c1[1]];
      const p2 = players[c2[0]];
      const p3 = players[c2[1]];

      if (strict && isBlockedInIndex(p0.id, p1.id, p2.id, p3.id, index)) {
        continue;
      }

      const diff = round1(
        Math.abs(Number(p0.skill) + Number(p1.skill) - (Number(p2.skill) + Number(p3.skill)))
      );
      const penalty = computePenaltyFromIndex(p0.id, p1.id, p2.id, p3.id, index);
      const score = diff * 10000 + penalty;

      if (score < bestScore) {
        bestScore = score;
        bestDiff = diff;
        bestOrder = [p0, p1, p2, p3];
      }
    }
    if (bestScore < Number.POSITIVE_INFINITY) break;
  }

  const reasons = getDuplicateReasonsFromIndex(
    [bestOrder[0], bestOrder[1]],
    [bestOrder[2], bestOrder[3]],
    index
  );

  return {
    diff: bestDiff,
    teams: bestOrder,
    isDuplicate: reasons.length > 0,
    reasons,
  };
}

type WindowTables = {
  skills: Float64Array;
  playCounts: Uint16Array;
  minPlayCount: number;
  waitMinsToday: Float64Array;
  teamBlocked: Uint8Array;
  teamCounts: Uint16Array;
  oppCounts: Uint16Array;
  pairMeets: Uint16Array;
  lastPartnerMask: Uint8Array;
  lastPeerMask: Uint8Array;
};

function buildWindowTables<T extends Player>(
  queue: T[],
  windowSize: number,
  index: HistoryIndex,
  targetDate: Date
): WindowTables {
  const skills = new Float64Array(windowSize);
  const playCounts = new Uint16Array(windowSize);
  const waitMinsToday = new Float64Array(windowSize);
  const teamBlocked = new Uint8Array(windowSize * windowSize);
  const teamCounts = new Uint16Array(windowSize * windowSize);
  const oppCounts = new Uint16Array(windowSize * windowSize);
  const pairMeets = new Uint16Array(windowSize * windowSize);
  const lastPartnerMask = new Uint8Array(windowSize * windowSize);
  const lastPeerMask = new Uint8Array(windowSize * windowSize);

  const nowMs = targetDate.getTime();
  const { startIso } = getBangkokDayRange(getBangkokDateStr(targetDate));
  const todayStartMs = new Date(startIso).getTime();

  let minPlayCount = Number.POSITIVE_INFINITY;
  for (let a = 0; a < windowSize; a++) {
    skills[a] = Number(queue[a].skill ?? 2);
    const pc = Math.max(0, Number(queue[a].playCount ?? queue[a].play_count ?? 0) || 0);
    playCounts[a] = pc;
    if (pc < minPlayCount) minPlayCount = pc;

    // Clamp player queue timestamp to today's Bangkok start so leftover timestamps
    // from prior days never create runaway wait-time distortions.
    const rawTs = queue[a].timestamp ?? queue[a].ts;
    const tsMs = rawTs ? new Date(rawTs).getTime() : nowMs;
    const clampedTsMs = Number.isFinite(tsMs) ? Math.max(todayStartMs, Math.min(nowMs, tsMs)) : nowMs;
    waitMinsToday[a] = Math.min(180, Math.max(0, (nowMs - clampedTsMs) / 60000));
  }
  if (!Number.isFinite(minPlayCount)) minPlayCount = 0;

  if (index.matchCount > 0) {
    for (let a = 0; a < windowSize; a++) {
      const idA = String(queue[a].id);
      const lastPeersA = index.lastMatchPeers.get(idA);
      const lastPartnerA = index.lastPartner.get(idA);

      for (let b = a + 1; b < windowSize; b++) {
        const idB = String(queue[b].id);
        const pk = pairKey(idA, idB);
        const ab = a * windowSize + b;
        const ba = b * windowSize + a;

        if (index.teamSet.has(pk)) {
          teamBlocked[ab] = 1;
          teamBlocked[ba] = 1;
        }
        const tc = index.teamCount.get(pk) ?? 0;
        if (tc > 0) {
          teamCounts[ab] = tc;
          teamCounts[ba] = tc;
        }
        const oc = index.opponentCount.get(pk) ?? 0;
        if (oc > 0) {
          oppCounts[ab] = oc;
          oppCounts[ba] = oc;
        }
        const cnt = index.pairMeetCount.get(pk) ?? 0;
        if (cnt > 0) {
          pairMeets[ab] = cnt;
          pairMeets[ba] = cnt;
        }
        if (lastPartnerA === idB || index.lastPartner.get(idB) === idA) {
          lastPartnerMask[ab] = 1;
          lastPartnerMask[ba] = 1;
        }
        if ((lastPeersA && lastPeersA.has(idB)) || index.lastMatchPeers.get(idB)?.has(idA)) {
          lastPeerMask[ab] = 1;
          lastPeerMask[ba] = 1;
        }
      }
    }
  }

  return {
    skills,
    playCounts,
    minPlayCount,
    waitMinsToday,
    teamBlocked,
    teamCounts,
    oppCounts,
    pairMeets,
    lastPartnerMask,
    lastPeerMask,
  };
}

function hasFoursomeFast<T extends Player>(
  queue: T[],
  i: number,
  j: number,
  k: number,
  l: number,
  windowSize: number,
  pairMeets: Uint16Array,
  index: HistoryIndex
): boolean {
  if (index.foursomeSet.size === 0) return false;
  if (
    pairMeets[i * windowSize + j] === 0 ||
    pairMeets[i * windowSize + k] === 0 ||
    pairMeets[i * windowSize + l] === 0 ||
    pairMeets[j * windowSize + k] === 0 ||
    pairMeets[j * windowSize + l] === 0 ||
    pairMeets[k * windowSize + l] === 0
  ) {
    return false;
  }
  return index.foursomeSet.has(
    foursomeKey(String(queue[i].id), String(queue[j].id), String(queue[k].id), String(queue[l].id))
  );
}

/**
 * Evaluates a single split (a, b) vs (c, d) in O(1) using precomputed TypedArrays,
 * applying both the selected Core Mode and all 6 composable MatchRules checkboxes.
 */
function scoreCandidateSplit<T extends Player>(
  mode: MatchMode,
  rules: MatchRules,
  queue: T[],
  a: number,
  b: number,
  c: number,
  d: number,
  tuple: readonly [number, number, number, number],
  windowSize: number,
  tables: WindowTables,
  index: HistoryIndex,
  fourRepeat: boolean,
  relaxedPass: boolean,
  ignoreQueueCost = false
): { score: number; diff: number; spread: number; blocked: boolean; strictDiff1Blocked: boolean } {
  const {
    skills,
    playCounts,
    minPlayCount,
    waitMinsToday,
    teamBlocked,
    teamCounts,
    oppCounts,
    pairMeets,
    lastPartnerMask,
    lastPeerMask,
  } = tables;

  const t1Dup = teamBlocked[a * windowSize + b] === 1;
  const t2Dup = teamBlocked[c * windowSize + d] === 1;
  const blocked = rules.noRepeatToday ? fourRepeat || t1Dup || t2Dup : false;

  const s1a = skills[a];
  const s1b = skills[b];
  const s2a = skills[c];
  const s2b = skills[d];

  const minS = Math.min(s1a, s1b, s2a, s2b);
  const maxS = Math.max(s1a, s1b, s2a, s2b);
  const spread = round1(maxS - minS);
  const d1 = Math.abs(s1a - s1b);
  const d2 = Math.abs(s2a - s2b);
  const diff = round1(Math.abs(s1a + s1b - (s2a + s2b)));

  const [i, j, k, l] = tuple;

  // History penalties (today only)
  const pairSum =
    pairMeets[i * windowSize + j] +
    pairMeets[i * windowSize + k] +
    pairMeets[i * windowSize + l] +
    pairMeets[j * windowSize + k] +
    pairMeets[j * windowSize + l] +
    pairMeets[k * windowSize + l];

  const oppSum =
    oppCounts[a * windowSize + c] +
    oppCounts[a * windowSize + d] +
    oppCounts[b * windowSize + c] +
    oppCounts[b * windowSize + d];

  const t1RepeatCnt = teamCounts[a * windowSize + b];
  const t2RepeatCnt = teamCounts[c * windowSize + d];

  const backToBackPartner =
    (lastPartnerMask[a * windowSize + b] ? 1 : 0) +
    (lastPartnerMask[c * windowSize + d] ? 1 : 0);

  const recentPeerOverlap =
    lastPeerMask[a * windowSize + b] +
    lastPeerMask[a * windowSize + c] +
    lastPeerMask[a * windowSize + d] +
    lastPeerMask[b * windowSize + c] +
    lastPeerMask[b * windowSize + d] +
    lastPeerMask[c * windowSize + d];

  const exactRepeat =
    relaxedPass &&
    rules.noRepeatToday &&
    index.exactMatchSet.size > 0 &&
    index.exactMatchSet.has(
      exactMatchKey(
        pairKey(String(queue[a].id), String(queue[b].id)),
        pairKey(String(queue[c].id), String(queue[d].id))
      )
    );

  const peerWeight = rules.freshPeers ? 3 : 1;
  let historyPenalty = 0;
  if (rules.noRepeatToday) {
    historyPenalty =
      (exactRepeat ? 45000 : 0) +
      (t1RepeatCnt * 18000 + t2RepeatCnt * 18000) +
      (fourRepeat ? 7500 : 0) +
      backToBackPartner * 3500 * peerWeight +
      recentPeerOverlap * 240 * peerWeight +
      oppSum * 240 * peerWeight +
      pairSum * 150 * peerWeight;
  } else if (rules.freshPeers) {
    historyPenalty =
      backToBackPartner * 5500 +
      recentPeerOverlap * 720 +
      oppSum * 720 +
      pairSum * 450;
  }

  // Rule: Equal Daily Games (strictly today's play counts)
  const excessGames =
    (playCounts[i] - minPlayCount) +
    (playCounts[j] - minPlayCount) +
    (playCounts[k] - minPlayCount) +
    (playCounts[l] - minPlayCount);
  const equalGamesCost = rules.equalGames
    ? excessGames * (rules.fifoFirst ? 2200 : 5200)
    : 0;

  // Rule: FIFO First-Come First-Played (counted from approval time today)
  const avgWaitBonus =
    (waitMinsToday[i] + waitMinsToday[j] + waitMinsToday[k] + waitMinsToday[l]) * 28;
  const frontAnchorCost = i === 0 ? 0 : 4800 + i * 1800 + waitMinsToday[0] * 120;
  const queueCost =
    ignoreQueueCost || !rules.fifoFirst
      ? 0
      : frontAnchorCost + j * 320 + k * 180 + l * 110 - avgWaitBonus;

  // Rule: Strict Skill Diff <= 1
  // For balanced/similar-skill: all 4 players stay within spread <= 1.
  // For skill-gap (mentoring): keeps team total diff <= 1 while still allowing mentor+novice pairing.
  let strictDiff1Blocked = false;
  let strictDiff1Penalty = 0;
  if (rules.strictSkillDiff1) {
    if (mode === 'skill-gap') {
      strictDiff1Blocked = diff > 1;
      strictDiff1Penalty = diff > 1 ? 18000 + (diff - 1) * 14000 : 0;
    } else {
      strictDiff1Blocked = spread > 1;
      strictDiff1Penalty = spread > 1 ? 18000 + (spread - 1) * 16000 : spread * 1200;
    }
  }

  let score: number;
  switch (mode) {
    case 'similar-skill': {
      // Keep all 4 players in the closest skill tier (spread <= 1 preferred)
      const spreadPenalty = spread <= 1 ? spread * 3500 : 12000 + (spread - 1) * 14000;
      score =
        spreadPenalty +
        strictDiff1Penalty +
        diff * 2800 +
        equalGamesCost +
        historyPenalty +
        queueCost * 1.1;
      break;
    }
    case 'skill-gap': {
      // Pair strong+weak vs strong+weak (balanced totals + mentoring gap)
      const mixBonus = Math.min(d1, 3) * 1600 + Math.min(d2, 3) * 1600;
      const flatTeamPenalty = (d1 < 0.5 ? 2800 : 0) + (d2 < 0.5 ? 2800 : 0);
      score =
        diff * 11000 +
        strictDiff1Penalty +
        flatTeamPenalty -
        mixBonus +
        equalGamesCost +
        historyPenalty +
        queueCost * 1.15;
      break;
    }
    case 'balanced':
    default: {
      // Best all-round balanced mode: fair team total (diff === 0 favored),
      // comfortable partner gap (<= 2), combined with active rule checkboxes.
      const partnerGapPenalty =
        (d1 > 2 ? 3200 + (d1 - 2) * 1600 : d1 * 180) +
        (d2 > 2 ? 3200 + (d2 - 2) * 1600 : d2 * 180);
      score =
        diff * 9500 +
        partnerGapPenalty +
        strictDiff1Penalty +
        equalGamesCost +
        historyPenalty +
        queueCost * 1.25;
      break;
    }
  }

  return { score, diff, spread, blocked, strictDiff1Blocked };
}

function extractRandomMatch<T extends Player>(
  queue: T[],
  index: HistoryIndex,
  targetDate: Date,
  rules: MatchRules,
  options?: ExtractMatchOptions
): ExtractedMatch<T> | null {
  if (queue.length < 4) return null;

  const { pool, sourceIndices, mixedZoneFallback } = selectZonePool(queue, rules);
  if (pool.length < 4) return null;

  const windowSize = Math.min(pool.length, rules.strictSkillDiff1 || rules.equalGames ? 20 : 16);
  const tables = buildWindowTables(pool, windowSize, index, targetDate);

  const seedVal =
    options?.seed ??
    hashString(
      pool
        .slice(0, windowSize)
        .map((p) => p.id)
        .join(',') + `|${index.matchCount}|${JSON.stringify(rules)}`
    );
  const rand = mulberry32(seedVal);

  // Build candidate indices; when equalGames is enabled, shuffle within each play-count bucket so fewer games go first
  const buildOrderedPool = (indices: number[]) => {
    if (!rules.equalGames) return fisherYatesShuffle(indices, rand);
    const buckets = new Map<number, number[]>();
    for (const idx of indices) {
      const pc = tables.playCounts[idx];
      const arr = buckets.get(pc) ?? [];
      arr.push(idx);
      buckets.set(pc, arr);
    }
    const sortedCounts = [...buckets.keys()].sort((a, b) => a - b);
    const out: number[] = [];
    for (const c of sortedCounts) {
      out.push(...fisherYatesShuffle(buckets.get(c)!, rand));
    }
    return out;
  };

  const restIndices = buildOrderedPool(Array.from({ length: windowSize - 1 }, (_, idx) => idx + 1));
  const fullShuffled = buildOrderedPool(Array.from({ length: windowSize }, (_, idx) => idx));

  const candidateSets: Array<[number, number, number, number]> = [];
  const seenTupleKey = new Set<string>();
  const pushTuple = (a: number, b: number, c: number, d: number) => {
    const sorted = [a, b, c, d].sort((x, y) => x - y) as [number, number, number, number];
    const key = `${sorted[0]}-${sorted[1]}-${sorted[2]}-${sorted[3]}`;
    if (!seenTupleKey.has(key)) {
      seenTupleKey.add(key);
      candidateSets.push(sorted);
    }
  };

  if (rules.fifoFirst) {
    // Anchor #0 (longest waiting) into first candidate batch
    for (let s = 0; s + 3 <= restIndices.length && candidateSets.length < 30; s += 1) {
      pushTuple(0, restIndices[s], restIndices[s + 1], restIndices[s + 2]);
    }
  }
  // Fill with randomized groups (and extra random draws if strictSkillDiff1 needs more combinations)
  for (let s = 0; s + 4 <= fullShuffled.length && candidateSets.length < 70; s += 1) {
    pushTuple(fullShuffled[s], fullShuffled[s + 1], fullShuffled[s + 2], fullShuffled[s + 3]);
  }
  for (let draw = 0; draw < 40 && candidateSets.length < 110; draw++) {
    const pick = fisherYatesShuffle(fullShuffled.slice(0, Math.min(fullShuffled.length, 16)), rand);
    if (pick.length >= 4) {
      pushTuple(pick[0], pick[1], pick[2], pick[3]);
    }
  }

  let bestFallback: ExtractedMatch<T> | null = null;
  let bestFallbackPenalty = Number.POSITIVE_INFINITY;

  const mapBackIndices = (tuple: [number, number, number, number]): [number, number, number, number] =>
    sourceIndices
      ? (tuple.map((idx) => sourceIndices[idx]) as [number, number, number, number])
      : tuple;

  for (const idxTuple of candidateSets) {
    const p: [T, T, T, T] = [
      pool[idxTuple[0]],
      pool[idxTuple[1]],
      pool[idxTuple[2]],
      pool[idxTuple[3]],
    ];

    const shuffledCombos = fisherYatesShuffle([...COMBOS], rand);
    for (const [c1, c2] of shuffledCombos) {
      const t1: [T, T] = [p[c1[0]], p[c1[1]]];
      const t2: [T, T] = [p[c2[0]], p[c2[1]]];
      const sig = buildMatchSignature(
        [String(t1[0].id), String(t1[1].id)],
        [String(t2[0].id), String(t2[1].id)]
      );
      const isExcluded = options?.excludeMatchKeys?.has(sig) ?? false;

      const diff = round1(
        Math.abs(Number(t1[0].skill) + Number(t1[1].skill) - (Number(t2[0].skill) + Number(t2[1].skill)))
      );
      const minS = Math.min(
        Number(t1[0].skill),
        Number(t1[1].skill),
        Number(t2[0].skill),
        Number(t2[1].skill)
      );
      const maxS = Math.max(
        Number(t1[0].skill),
        Number(t1[1].skill),
        Number(t2[0].skill),
        Number(t2[1].skill)
      );
      const spread = round1(maxS - minS);

      const blockedByRepeat =
        rules.noRepeatToday &&
        isBlockedInIndex(String(t1[0].id), String(t1[1].id), String(t2[0].id), String(t2[1].id), index);
      const blockedBySpread = rules.strictSkillDiff1 && spread > 1;
      const recencyPen = rules.freshPeers
        ? computeRecencyPenalty(String(t1[0].id), String(t1[1].id), String(t2[0].id), String(t2[1].id), index)
        : 0;

      const excessGames = rules.equalGames
        ? (tables.playCounts[idxTuple[0]] - tables.minPlayCount) +
          (tables.playCounts[idxTuple[1]] - tables.minPlayCount) +
          (tables.playCounts[idxTuple[2]] - tables.minPlayCount) +
          (tables.playCounts[idxTuple[3]] - tables.minPlayCount)
        : 0;

      if (!isExcluded && !blockedByRepeat && !blockedBySpread && (!rules.freshPeers || recencyPen === 0)) {
        const reasons = getDuplicateReasonsFromIndex(t1, t2, index);
        return {
          players: [t1[0], t1[1], t2[0], t2[1]],
          teams: [t1, t2],
          diff,
          indices: mapBackIndices(idxTuple),
          isDuplicate: reasons.length > 0,
          reasons,
          qualityTag: deriveQualityTag('random', rules, diff, spread, reasons.length > 0, mixedZoneFallback),
        };
      }

      const historyPen = rules.noRepeatToday
        ? computePenaltyFromIndex(
            String(t1[0].id),
            String(t1[1].id),
            String(t2[0].id),
            String(t2[1].id),
            index,
            rules.freshPeers ? 3 : 1
          )
        : recencyPen * 3;
      const spreadPen = rules.strictSkillDiff1 && spread > 1 ? 18000 + (spread - 1) * 14000 : 0;
      const gamesPen = excessGames * 2200;
      const fifoPen = rules.fifoFirst && idxTuple[0] !== 0 ? 4800 + idxTuple[0] * 1400 : 0;
      const penalty = historyPen + spreadPen + gamesPen + fifoPen + (isExcluded ? 25000 : 0);

      if (penalty < bestFallbackPenalty) {
        bestFallbackPenalty = penalty;
        const reasons = getDuplicateReasonsFromIndex(t1, t2, index);
        bestFallback = {
          players: [t1[0], t1[1], t2[0], t2[1]],
          teams: [t1, t2],
          diff,
          indices: mapBackIndices(idxTuple),
          isDuplicate: reasons.length > 0,
          reasons,
          qualityTag: deriveQualityTag('random', rules, diff, spread, reasons.length > 0, mixedZoneFallback),
        };
      }
    }
  }

  return bestFallback;
}

/**
 * Extracts the single best 4-player match from the waiting queue according to `mode` and `rules`.
 * Operates strictly on precomputed O(1) lookup tables within a bounded candidate window (<= 20 players),
 * using ONLY today's match history and today's play counts.
 */
export function extractBestMatch<T extends Player>(
  queue: T[],
  history: MatchHistory[] | HistoryIndex = [],
  targetDate: Date = new Date(),
  mode: MatchMode = 'balanced',
  options?: ExtractMatchOptions
): ExtractedMatch<T> | null {
  if (!queue || queue.length < 4) return null;

  const normalizedMode = normalizeMatchMode(mode);
  if (normalizedMode === 'manual') return null;

  const rules: MatchRules = options?.rules ?? DEFAULT_MATCH_RULES;
  const index = Array.isArray(history) ? buildHistoryIndex(history, targetDate) : history;

  if (normalizedMode === 'random') {
    return extractRandomMatch(queue, index, targetDate, rules, options);
  }

  const { pool, sourceIndices, mixedZoneFallback } = selectZonePool(queue, rules);
  if (pool.length < 4) return null;

  const wideSearch =
    normalizedMode === 'similar-skill' ||
    rules.strictSkillDiff1 ||
    rules.splitSkillZones ||
    rules.equalGames ||
    !rules.fifoFirst;

  const windowSize = Math.min(pool.length, wideSearch ? 20 : 16);
  const maxI = Math.min(windowSize - 3, wideSearch ? 8 : 5);
  const tables = buildWindowTables(pool, windowSize, index, targetDate);

  // Pass 1 (strict): honor noRepeatToday, strictSkillDiff1, and excluded signatures
  // Pass 2 (relaxed): fallback minimizing total penalty so the queue NEVER stalls
  for (const strict of [true, false]) {
    let bestScore = Number.POSITIVE_INFINITY;
    let bestTuple: [number, number, number, number] | null = null;
    let bestSplitIdx = 0;
    let bestDiff = 0;
    let bestSpread = 0;

    for (let i = 0; i < maxI; i++) {
      const jMax = wideSearch ? windowSize - 2 : Math.min(windowSize - 2, i + 7);
      for (let j = i + 1; j < jMax; j++) {
        const kMax = wideSearch ? windowSize - 1 : Math.min(windowSize - 1, j + 7);
        for (let k = j + 1; k < kMax; k++) {
          const lMax = wideSearch ? windowSize : Math.min(windowSize, k + 7);
          for (let l = k + 1; l < lMax; l++) {
            const fourRepeat = hasFoursomeFast(
              pool,
              i,
              j,
              k,
              l,
              windowSize,
              tables.pairMeets,
              index
            );
            if (strict && rules.noRepeatToday && fourRepeat) continue;

            const idxArr: [number, number, number, number] = [i, j, k, l];

            for (let sIdx = 0; sIdx < 3; sIdx++) {
              const [c1, c2] = COMBOS[sIdx];
              const a = idxArr[c1[0]];
              const b = idxArr[c1[1]];
              const c = idxArr[c2[0]];
              const d = idxArr[c2[1]];

              const evalRes = scoreCandidateSplit(
                normalizedMode,
                rules,
                pool,
                a,
                b,
                c,
                d,
                idxArr,
                windowSize,
                tables,
                index,
                fourRepeat,
                !strict
              );

              if (strict && evalRes.blocked) continue;
              if (strict && evalRes.strictDiff1Blocked) continue;

              const sig =
                options?.excludeMatchKeys && options.excludeMatchKeys.size > 0
                  ? buildMatchSignature(
                      [String(pool[a].id), String(pool[b].id)],
                      [String(pool[c].id), String(pool[d].id)]
                    )
                  : '';

              if (strict && sig && options?.excludeMatchKeys?.has(sig)) continue;

              const finalScore =
                evalRes.score + (sig && options?.excludeMatchKeys?.has(sig) ? 35000 : 0);

              if (finalScore < bestScore) {
                bestScore = finalScore;
                bestTuple = idxArr;
                bestSplitIdx = sIdx;
                bestDiff = evalRes.diff;
                bestSpread = evalRes.spread;
              }
            }
          }
        }
      }
    }

    if (bestTuple) {
      const [c1, c2] = COMBOS[bestSplitIdx];
      const t1: [T, T] = [pool[bestTuple[c1[0]]], pool[bestTuple[c1[1]]]];
      const t2: [T, T] = [pool[bestTuple[c2[0]]], pool[bestTuple[c2[1]]]];
      const reasons = getDuplicateReasonsFromIndex(t1, t2, index);
      return {
        players: [t1[0], t1[1], t2[0], t2[1]],
        teams: [t1, t2],
        diff: bestDiff,
        indices: sourceIndices
          ? (bestTuple.map((idx) => sourceIndices[idx]) as [number, number, number, number])
          : bestTuple,
        isDuplicate: reasons.length > 0,
        reasons,
        qualityTag: deriveQualityTag(
          normalizedMode,
          rules,
          bestDiff,
          bestSpread,
          reasons.length > 0,
          mixedZoneFallback
        ),
      };
    }
  }

  return null;
}

/**
 * Jointly optimizes the final 8-player pool into 2 matches (35 partitions x 9 split pairs = 315 checks)
 * so greedy extraction never leaves an orphaned duplicate or lopsided final match.
 */
function optimizeFinalTwoMatches<T extends Player>(
  eightPlayers: T[],
  index: HistoryIndex,
  targetDate: Date,
  mode: MatchMode,
  rules: MatchRules
): [ExtractedMatch<T>, ExtractedMatch<T>] | null {
  if (eightPlayers.length !== 8 || mode === 'random' || mode === 'manual') return null;

  // When splitSkillZones is active and the 8 players cannot be split into two pure-zone groups
  // (e.g. 5 beginners + 3 advanced), return null so greedy extraction still keeps Match 1 pure-zone!
  if (rules.splitSkillZones) {
    const begCount = eightPlayers.filter((p) => getSkillZone(Number(p.skill)) === 'beginner').length;
    if (begCount !== 0 && begCount !== 4 && begCount !== 8) {
      return null;
    }
  }

  const tables = buildWindowTables(eightPlayers, 8, index, targetDate);

  let bestCombinedScore = Number.POSITIVE_INFINITY;
  let bestPair: {
    g1: [number, number, number, number];
    s1: number;
    d1: number;
    sp1: number;
    g2: [number, number, number, number];
    s2: number;
    d2: number;
    sp2: number;
  } | null = null;

  // Fix index 0 in group 1 so there are exactly C(7,3) = 35 unique partitions
  for (let b = 1; b < 6; b++) {
    for (let c = b + 1; c < 7; c++) {
      for (let d = c + 1; d < 8; d++) {
        const g1: [number, number, number, number] = [0, b, c, d];
        const g2Arr: number[] = [];
        for (let x = 1; x < 8; x++) {
          if (x !== b && x !== c && x !== d) g2Arr.push(x);
        }
        const g2: [number, number, number, number] = [g2Arr[0], g2Arr[1], g2Arr[2], g2Arr[3]];

        if (
          rules.splitSkillZones &&
          (!hasOneSkillZone(g1.map((playerIndex) => eightPlayers[playerIndex])) ||
            !hasOneSkillZone(g2.map((playerIndex) => eightPlayers[playerIndex])))
        ) {
          continue;
        }

        const f1 = hasFoursomeFast(eightPlayers, g1[0], g1[1], g1[2], g1[3], 8, tables.pairMeets, index);
        const f2 = hasFoursomeFast(eightPlayers, g2[0], g2[1], g2[2], g2[3], 8, tables.pairMeets, index);

        // Find best split for g1
        let bestS1 = 0;
        let bestScore1 = Number.POSITIVE_INFINITY;
        let bestDiff1 = 0;
        let bestSpread1 = 0;
        for (let sIdx = 0; sIdx < 3; sIdx++) {
          const [c1, c2] = COMBOS[sIdx];
          const res = scoreCandidateSplit(
            mode,
            rules,
            eightPlayers,
            g1[c1[0]],
            g1[c1[1]],
            g1[c2[0]],
            g1[c2[1]],
            g1,
            8,
            tables,
            index,
            f1,
            true
          );
          if (res.score < bestScore1) {
            bestScore1 = res.score;
            bestS1 = sIdx;
            bestDiff1 = res.diff;
            bestSpread1 = res.spread;
          }
        }

        // Find best split for g2 (Match 2 plays after g1, so score quality/history without penalizing higher queue indices)
        let bestS2 = 0;
        let bestScore2 = Number.POSITIVE_INFINITY;
        let bestDiff2 = 0;
        let bestSpread2 = 0;
        for (let sIdx = 0; sIdx < 3; sIdx++) {
          const [c1, c2] = COMBOS[sIdx];
          const res = scoreCandidateSplit(
            mode,
            rules,
            eightPlayers,
            g2[c1[0]],
            g2[c1[1]],
            g2[c2[0]],
            g2[c2[1]],
            g2,
            8,
            tables,
            index,
            f2,
            true,
            true
          );
          if (res.score < bestScore2) {
            bestScore2 = res.score;
            bestS2 = sIdx;
            bestDiff2 = res.diff;
            bestSpread2 = res.spread;
          }
        }

        const totalScore = bestScore1 + bestScore2;
        if (totalScore < bestCombinedScore) {
          bestCombinedScore = totalScore;
          bestPair = {
            g1,
            s1: bestS1,
            d1: bestDiff1,
            sp1: bestSpread1,
            g2,
            s2: bestS2,
            d2: bestDiff2,
            sp2: bestSpread2,
          };
        }
      }
    }
  }

  if (!bestPair) return null;

  const makeMatch = (
    g: [number, number, number, number],
    sIdx: number,
    diff: number,
    spread: number
  ): ExtractedMatch<T> => {
    const [c1, c2] = COMBOS[sIdx];
    const t1: [T, T] = [eightPlayers[g[c1[0]]], eightPlayers[g[c1[1]]]];
    const t2: [T, T] = [eightPlayers[g[c2[0]]], eightPlayers[g[c2[1]]]];
    const reasons = getDuplicateReasonsFromIndex(t1, t2, index);
    return {
      players: [t1[0], t1[1], t2[0], t2[1]],
      teams: [t1, t2],
      diff,
      indices: g,
      isDuplicate: reasons.length > 0,
      reasons,
      qualityTag: deriveQualityTag(mode, rules, diff, spread, reasons.length > 0, false),
    };
  };

  return [
    makeMatch(bestPair.g1, bestPair.s1, bestPair.d1, bestPair.sp1),
    makeMatch(bestPair.g2, bestPair.s2, bestPair.d2, bestPair.sp2),
  ];
}

export function predictNextMatches<T extends Player>(
  queue: T[],
  history: MatchHistory[] = [],
  targetDate: Date = new Date(),
  mode: MatchMode = 'balanced',
  maxMatches = 25,
  rules: MatchRules = DEFAULT_MATCH_RULES
): Array<ExtractedMatch<T>> {
  const normalizedMode = normalizeMatchMode(mode);
  if (normalizedMode === 'manual') return [];

  const workingQueue = queue.filter((p) => !isPlayerPaused(p));
  if (workingQueue.length < 4) return [];

  const workingIndex = buildHistoryIndex(history, targetDate);
  const predicted: Array<ExtractedMatch<T>> = [];

  while (workingQueue.length >= 4 && predicted.length < maxMatches) {
    // Joint 2-match optimization when exactly 8 players remain
    if (
      workingQueue.length === 8 &&
      predicted.length + 2 <= maxMatches &&
      normalizedMode !== 'random'
    ) {
      const joint = optimizeFinalTwoMatches(
        workingQueue,
        workingIndex,
        targetDate,
        normalizedMode,
        rules
      );
      if (joint) {
        predicted.push(joint[0], joint[1]);
        addMatchToHistoryIndex(
          workingIndex,
          [String(joint[0].teams[0][0].id), String(joint[0].teams[0][1].id)],
          [String(joint[0].teams[1][0].id), String(joint[0].teams[1][1].id)]
        );
        addMatchToHistoryIndex(
          workingIndex,
          [String(joint[1].teams[0][0].id), String(joint[1].teams[0][1].id)],
          [String(joint[1].teams[1][0].id), String(joint[1].teams[1][1].id)]
        );
        break;
      }
    }

    const match = extractBestMatch(workingQueue, workingIndex, targetDate, normalizedMode, { rules });
    if (!match) break;

    predicted.push(match);
    addMatchToHistoryIndex(
      workingIndex,
      [String(match.teams[0][0].id), String(match.teams[0][1].id)],
      [String(match.teams[1][0].id), String(match.teams[1][1].id)]
    );

    const removeSet = new Set(match.indices);
    for (let idx = workingQueue.length - 1; idx >= 0; idx--) {
      if (removeSet.has(idx)) {
        workingQueue.splice(idx, 1);
      }
    }
  }

  return predicted;
}

/**
 * Resolves raw manual_previews rows against current waiting players,
 * dropping stale rows where any player is no longer in the waiting queue.
 */
export function resolveManualPreviews(
  waiting: WaitingPlayer[],
  manualRows: ManualPreviewRow[] = [],
  historyIndex?: HistoryIndex
): { resolved: PreviewMatch[]; usedPlayerIds: Set<string> } {
  const waitingMap = new Map<string, WaitingPlayer>();
  for (const p of waiting) {
    waitingMap.set(String(p.id), toWaitingPlayer(p));
  }

  const index = historyIndex ? cloneHistoryIndex(historyIndex) : createEmptyHistoryIndex();
  const usedPlayerIds = new Set<string>();
  const resolved: PreviewMatch[] = [];

  for (const row of manualRows) {
    const ids = [row.p1_id, row.p2_id, row.p3_id, row.p4_id].map((x) => String(x || '').trim());
    if (ids.some((id) => !id)) continue;
    if (new Set(ids).size !== 4) continue;
    if (ids.some((id) => usedPlayerIds.has(id))) continue;

    const p1 = waitingMap.get(ids[0]);
    const p2 = waitingMap.get(ids[1]);
    const p3 = waitingMap.get(ids[2]);
    const p4 = waitingMap.get(ids[3]);
    if (!p1 || !p2 || !p3 || !p4) continue;

    ids.forEach((id) => usedPlayerIds.add(id));

    const diff = round1(Math.abs(p1.skill + p2.skill - (p3.skill + p4.skill)));
    const reasons = getDuplicateReasonsFromIndex([p1, p2], [p3, p4], index);

    resolved.push({
      dbId: row.id != null && String(row.id).trim() !== '' ? row.id : null,
      matchId: String(row.court_name || `manual-${row.id}`),
      isManual: true,
      matchNumber: resolved.length + 1,
      teams: [
        [p1, p2],
        [p3, p4],
      ],
      diff,
      isDuplicate: reasons.length > 0,
      reasons,
      qualityTag: reasons.length > 0 ? 'ซ้ำวันนี้' : 'จัดมือ',
    });

    addMatchToHistoryIndex(index, [p1.id, p2.id], [p3.id, p4.id]);
  }

  return { resolved, usedPlayerIds };
}

/**
 * Single Source of Truth preview generator used by both /api/state and lib/autoMatch.ts.
 * Includes resolved manual previews first, followed by mode-generated matches for remaining active players.
 * Counts strictly TODAY's history & TODAY's play counts only.
 */
export function generatePreviewQueue(
  waiting: WaitingPlayer[],
  manualPreviews: Array<ManualPreviewRow | PreviewMatch> = [],
  matchMode: MatchMode = 'balanced',
  history: MatchHistory[] = [],
  targetDate: Date = new Date(),
  rules: MatchRules = DEFAULT_MATCH_RULES,
  autoOverrides: AutoSlotOverridesMap = {}
): PreviewMatch[] {
  const normalizedMode = normalizeMatchMode(matchMode);
  const workingIndex = buildHistoryIndex(history, targetDate);

  const normalizedManualRows: ManualPreviewRow[] = manualPreviews.map((m, idx) => {
    if ('teams' in m) {
      return {
        id: m.dbId != null && String(m.dbId).trim() !== '' ? m.dbId : idx + 1,
        court_name: m.matchId,
        p1_id: m.teams[0][0].id,
        p2_id: m.teams[0][1].id,
        p3_id: m.teams[1][0].id,
        p4_id: m.teams[1][1].id,
        is_manual: true,
      };
    }
    return m;
  });

  const { resolved: manualResolved, usedPlayerIds } = resolveManualPreviews(
    waiting,
    normalizedManualRows,
    workingIndex
  );

  for (const m of manualResolved) {
    addMatchToHistoryIndex(
      workingIndex,
      [m.teams[0][0].id, m.teams[0][1].id],
      [m.teams[1][0].id, m.teams[1][1].id]
    );
  }

  if (normalizedMode === 'manual') {
    return manualResolved;
  }

  const remainingPool = waiting
    .map(toWaitingPlayer)
    .filter((p) => !p.isPaused && !usedPlayerIds.has(p.id));

  const previews: PreviewMatch[] = [...manualResolved];
  const workingQueue = [...remainingPool];
  const maxAutoMatches = 25;

  const pushExtracted = (match: ExtractedMatch<WaitingPlayer>) => {
    const matchNumber = previews.length + 1;
    const t1: [WaitingPlayer, WaitingPlayer] = [
      toWaitingPlayer(match.teams[0][0]),
      toWaitingPlayer(match.teams[0][1]),
    ];
    const t2: [WaitingPlayer, WaitingPlayer] = [
      toWaitingPlayer(match.teams[1][0]),
      toWaitingPlayer(match.teams[1][1]),
    ];

    previews.push({
      dbId: null,
      matchId: `auto-${matchNumber}`,
      isManual: false,
      matchNumber,
      teams: [t1, t2],
      diff: match.diff,
      isDuplicate: match.isDuplicate,
      reasons: match.reasons,
      qualityTag: match.qualityTag,
    });

    addMatchToHistoryIndex(workingIndex, [t1[0].id, t1[1].id], [t2[0].id, t2[1].id]);
  };

  let autoSlotIndex = 0;

  while (workingQueue.length >= 4 && previews.length < manualResolved.length + maxAutoMatches) {
    // Check unlocked reshuffled slot override first (stays isManual: false so Admin can reshuffle again!)
    const slotOverride = autoOverrides[String(autoSlotIndex)];
    if (slotOverride) {
      const byId = new Map(workingQueue.map((p, idx) => [String(p.id), { player: p, idx }]));
      const found = slotOverride.ids.map((id) => byId.get(String(id)));
      if (found.every((entry) => Boolean(entry))) {
        const p1 = found[0]!.player;
        const p2 = found[1]!.player;
        const p3 = found[2]!.player;
        const p4 = found[3]!.player;
        const t1: [WaitingPlayer, WaitingPlayer] = [toWaitingPlayer(p1), toWaitingPlayer(p2)];
        const t2: [WaitingPlayer, WaitingPlayer] = [toWaitingPlayer(p3), toWaitingPlayer(p4)];
        const diff = round1(Math.abs(p1.skill + p2.skill - (p3.skill + p4.skill)));
        const reasons = getDuplicateReasonsFromIndex(t1, t2, workingIndex);
        const matchNumber = previews.length + 1;

        previews.push({
          dbId: null,
          matchId: `auto-${matchNumber}`,
          isManual: false,
          matchNumber,
          teams: [t1, t2],
          diff,
          isDuplicate: reasons.length > 0,
          reasons,
          qualityTag: reasons.length > 0 ? 'ซ้ำวันนี้' : 'สุ่มใหม่',
        });

        addMatchToHistoryIndex(workingIndex, [t1[0].id, t1[1].id], [t2[0].id, t2[1].id]);

        const removeSet = new Set(found.map((entry) => entry!.idx));
        for (let idx = workingQueue.length - 1; idx >= 0; idx--) {
          if (removeSet.has(idx)) {
            workingQueue.splice(idx, 1);
          }
        }
        autoSlotIndex++;
        continue;
      }
    }

    // Joint 2-match optimization when exactly 8 players remain and no override targets either final slot
    if (
      workingQueue.length === 8 &&
      previews.length + 2 <= manualResolved.length + maxAutoMatches &&
      normalizedMode !== 'random' &&
      !autoOverrides[String(autoSlotIndex)] &&
      !autoOverrides[String(autoSlotIndex + 1)]
    ) {
      const joint = optimizeFinalTwoMatches(
        workingQueue,
        workingIndex,
        targetDate,
        normalizedMode,
        rules
      );
      if (joint) {
        pushExtracted(joint[0]);
        pushExtracted(joint[1]);
        autoSlotIndex += 2;
        break;
      }
    }

    const match = extractBestMatch(workingQueue, workingIndex, targetDate, normalizedMode, { rules });
    if (!match) break;

    pushExtracted(match);
    autoSlotIndex++;

    const removeSet = new Set(match.indices);
    for (let idx = workingQueue.length - 1; idx >= 0; idx--) {
      if (removeSet.has(idx)) {
        workingQueue.splice(idx, 1);
      }
    }
  }

  return previews;
}

export function createMatchHistoryEntry(
  t1: string[],
  t2: string[],
  playedAt: string = new Date().toISOString()
): MatchHistory {
  return { t1, t2, playedAt };
}
