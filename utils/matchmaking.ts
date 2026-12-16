import { getBangkokDateStr } from '@/lib/time';
import {
  normalizeMatchMode,
  type ManualPreviewRow,
  type MatchMode,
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
  foursomeSet: Set<string>;
  exactMatchSet: Set<string>;
  pairMeetCount: Map<string, number>;
  matchCount: number;
};

export type ExtractedMatch<T extends Player = Player> = {
  players: [T, T, T, T];
  teams: [[T, T], [T, T]];
  diff: number;
  indices: [number, number, number, number];
  isDuplicate: boolean;
  reasons: string[];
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

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function foursomeKey(a: string, b: string, c: string, d: string): string {
  const arr = [a, b, c, d].sort();
  return `${arr[0]}|${arr[1]}|${arr[2]}|${arr[3]}`;
}

function exactMatchKey(t1Key: string, t2Key: string): string {
  return t1Key < t2Key ? `${t1Key}::${t2Key}` : `${t2Key}::${t1Key}`;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function isPlayerPaused(p: Player): boolean {
  return Boolean(p.isPaused || p.is_paused || (p.name && p.name.includes('(พัก)')));
}

function toWaitingPlayer(p: Player): WaitingPlayer {
  const ts = String(p.timestamp ?? p.ts ?? '');
  const playCount = Number(p.playCount ?? p.play_count ?? 0);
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

function isSameBangkokDay(dateStr: string, targetDayStr: string): boolean {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return true;
  return getBangkokDateStr(d) === targetDayStr;
}

export function createEmptyHistoryIndex(): HistoryIndex {
  return {
    teamSet: new Set<string>(),
    foursomeSet: new Set<string>(),
    exactMatchSet: new Set<string>(),
    pairMeetCount: new Map<string, number>(),
    matchCount: 0,
  };
}

export function cloneHistoryIndex(index: HistoryIndex): HistoryIndex {
  return {
    teamSet: new Set(index.teamSet),
    foursomeSet: new Set(index.foursomeSet),
    exactMatchSet: new Set(index.exactMatchSet),
    pairMeetCount: new Map(index.pairMeetCount),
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
  index.foursomeSet.add(foursomeKey(a, b, c, d));
  index.exactMatchSet.add(exactMatchKey(t1Key, t2Key));

  const pairs: Array<[string, string]> = [
    [a, b],
    [a, c],
    [a, d],
    [b, c],
    [b, d],
    [c, d],
  ];
  for (const [x, y] of pairs) {
    const pk = pairKey(x, y);
    index.pairMeetCount.set(pk, (index.pairMeetCount.get(pk) ?? 0) + 1);
  }
  index.matchCount++;
}

/**
 * Precomputes O(1) lookup structures for today's history in Asia/Bangkok timezone.
 */
export function buildHistoryIndex(
  history: MatchHistory[] = [],
  targetDate: Date = new Date(),
  limit = 100
): HistoryIndex {
  const index = createEmptyHistoryIndex();
  if (!history || history.length === 0) return index;

  const targetDayStr = getBangkokDateStr(targetDate);
  const todayEntries = history.filter((h) => {
    if (!h?.t1 || !h?.t2 || h.t1.length < 2 || h.t2.length < 2) return false;
    const dateStr = h.playedAt || h.created_at || h.timestamp;
    if (!dateStr) return true;
    return isSameBangkokDay(dateStr, targetDayStr);
  });

  const sorted =
    todayEntries.length > limit
      ? [...todayEntries]
          .sort((a, b) => {
            const ta = new Date(a.playedAt || a.created_at || a.timestamp || 0).getTime();
            const tb = new Date(b.playedAt || b.created_at || b.timestamp || 0).getTime();
            return tb - ta;
          })
          .slice(0, limit)
      : todayEntries;

  for (const h of sorted) {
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

function computePenaltyFromIndex(
  a: string,
  b: string,
  c: string,
  d: string,
  index: HistoryIndex
): number {
  if (index.matchCount === 0) return 0;

  let penalty = 0;
  const t1Key = pairKey(a, b);
  const t2Key = pairKey(c, d);

  if (index.exactMatchSet.has(exactMatchKey(t1Key, t2Key))) penalty += 30000;
  if (index.teamSet.has(t1Key)) penalty += 15000;
  if (index.teamSet.has(t2Key)) penalty += 15000;
  if (index.foursomeSet.has(foursomeKey(a, b, c, d))) penalty += 5000;

  const pairCounts =
    (index.pairMeetCount.get(t1Key) ?? 0) +
    (index.pairMeetCount.get(t2Key) ?? 0) +
    (index.pairMeetCount.get(pairKey(a, c)) ?? 0) +
    (index.pairMeetCount.get(pairKey(a, d)) ?? 0) +
    (index.pairMeetCount.get(pairKey(b, c)) ?? 0) +
    (index.pairMeetCount.get(pairKey(b, d)) ?? 0);

  penalty += pairCounts * 150;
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
    reasons.push('ซ้ำแบบ 4 คนเดิมเป๊ะ (ทีมเดิมเจอทีมเดิม)');
    return reasons;
  }

  if (index.teamSet.has(t1Key)) {
    reasons.push(`ซ้ำคู่เดิม (${getName(t1[0])} คู่ ${getName(t1[1])})`);
  }
  if (index.teamSet.has(t2Key)) {
    reasons.push(`ซ้ำคู่เดิม (${getName(t2[0])} คู่ ${getName(t2[1])})`);
  }
  if (reasons.length === 0 && index.foursomeSet.has(foursomeKey(a, b, c, d))) {
    reasons.push('ซ้ำกลุ่ม 4 คนเดิม (แค่สลับคู่)');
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

function extractRandomMatch<T extends Player>(
  queue: T[],
  index: HistoryIndex,
  seed?: number
): ExtractedMatch<T> | null {
  if (queue.length < 4) return null;

  const windowSize = Math.min(queue.length, 16);
  const seedVal =
    seed ??
    hashString(
      queue
        .slice(0, windowSize)
        .map((p) => p.id)
        .join(',') + `|${index.matchCount}`
    );
  const rand = mulberry32(seedVal);
  const shuffledIndices = fisherYatesShuffle(
    Array.from({ length: windowSize }, (_, i) => i),
    rand
  );

  // Try consecutive 4-player chunks from shuffled window first, then sliding windows
  const candidateSets: Array<[number, number, number, number]> = [];
  for (let start = 0; start + 4 <= shuffledIndices.length; start += 4) {
    candidateSets.push([
      shuffledIndices[start],
      shuffledIndices[start + 1],
      shuffledIndices[start + 2],
      shuffledIndices[start + 3],
    ]);
  }
  for (let start = 1; start + 4 <= Math.min(shuffledIndices.length, 12); start++) {
    candidateSets.push([
      shuffledIndices[start],
      shuffledIndices[start + 1],
      shuffledIndices[start + 2],
      shuffledIndices[start + 3],
    ]);
  }

  let bestFallback: ExtractedMatch<T> | null = null;
  let bestFallbackPenalty = Number.POSITIVE_INFINITY;

  for (const idxTuple of candidateSets) {
    const p: [T, T, T, T] = [
      queue[idxTuple[0]],
      queue[idxTuple[1]],
      queue[idxTuple[2]],
      queue[idxTuple[3]],
    ];

    const shuffledCombos = fisherYatesShuffle([...COMBOS], rand);
    for (const [c1, c2] of shuffledCombos) {
      const t1: [T, T] = [p[c1[0]], p[c1[1]]];
      const t2: [T, T] = [p[c2[0]], p[c2[1]]];
      const diff = round1(
        Math.abs(Number(t1[0].skill) + Number(t1[1].skill) - (Number(t2[0].skill) + Number(t2[1].skill)))
      );

      if (!isBlockedInIndex(t1[0].id, t1[1].id, t2[0].id, t2[1].id, index)) {
        const sortedIdx = [...idxTuple].sort((a, b) => a - b) as [number, number, number, number];
        return {
          players: [t1[0], t1[1], t2[0], t2[1]],
          teams: [t1, t2],
          diff,
          indices: sortedIdx,
          isDuplicate: false,
          reasons: [],
        };
      }

      const penalty = computePenaltyFromIndex(t1[0].id, t1[1].id, t2[0].id, t2[1].id, index);
      if (penalty < bestFallbackPenalty) {
        bestFallbackPenalty = penalty;
        const sortedIdx = [...idxTuple].sort((a, b) => a - b) as [number, number, number, number];
        const reasons = getDuplicateReasonsFromIndex(t1, t2, index);
        bestFallback = {
          players: [t1[0], t1[1], t2[0], t2[1]],
          teams: [t1, t2],
          diff,
          indices: sortedIdx,
          isDuplicate: reasons.length > 0,
          reasons,
        };
      }
    }
  }

  return bestFallback;
}

function buildWindowTables<T extends Player>(
  queue: T[],
  windowSize: number,
  index: HistoryIndex
): {
  skills: Float64Array;
  teamBlocked: Uint8Array;
  pairMeets: Uint16Array;
} {
  const skills = new Float64Array(windowSize);
  const teamBlocked = new Uint8Array(windowSize * windowSize);
  const pairMeets = new Uint16Array(windowSize * windowSize);

  for (let a = 0; a < windowSize; a++) {
    skills[a] = Number(queue[a].skill);
  }

  if (index.matchCount > 0) {
    for (let a = 0; a < windowSize; a++) {
      const idA = queue[a].id;
      for (let b = a + 1; b < windowSize; b++) {
        const pk = pairKey(idA, queue[b].id);
        const ab = a * windowSize + b;
        const ba = b * windowSize + a;
        if (index.teamSet.has(pk)) {
          teamBlocked[ab] = 1;
          teamBlocked[ba] = 1;
        }
        const cnt = index.pairMeetCount.get(pk) ?? 0;
        if (cnt > 0) {
          pairMeets[ab] = cnt;
          pairMeets[ba] = cnt;
        }
      }
    }
  }

  return { skills, teamBlocked, pairMeets };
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
  // Necessary condition: all 6 pairs must have met at least once today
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
  return index.foursomeSet.has(foursomeKey(queue[i].id, queue[j].id, queue[k].id, queue[l].id));
}

function extractSimilarSkillMatch<T extends Player>(
  queue: T[],
  index: HistoryIndex
): ExtractedMatch<T> | null {
  if (queue.length < 4) return null;

  const windowSize = Math.min(queue.length, 20);
  const maxI = Math.min(windowSize - 3, 8);
  const { skills, teamBlocked, pairMeets } = buildWindowTables(queue, windowSize, index);

  // Pass 1: spread <= 1 & not blocked
  // Pass 2: spread <= 1 (relaxed history)
  // Pass 3: any spread (minimize spread so queue never stalls)
  for (const pass of [1, 2, 3] as const) {
    let bestScore = Number.POSITIVE_INFINITY;
    let bestTuple: [number, number, number, number] | null = null;
    let bestSplitIdx = 0;
    let bestDiff = 0;

    for (let i = 0; i < maxI; i++) {
      const si = skills[i];
      for (let j = i + 1; j < windowSize - 2; j++) {
        const sj = skills[j];
        if (pass <= 2 && Math.abs(si - sj) > 1) continue;
        const min2 = si < sj ? si : sj;
        const max2 = si > sj ? si : sj;

        for (let k = j + 1; k < windowSize - 1; k++) {
          const sk = skills[k];
          const min3 = min2 < sk ? min2 : sk;
          const max3 = max2 > sk ? max2 : sk;
          if (pass <= 2 && max3 - min3 > 1) continue;

          for (let l = k + 1; l < windowSize; l++) {
            const sl = skills[l];
            const min4 = min3 < sl ? min3 : sl;
            const max4 = max3 > sl ? max3 : sl;
            const spread = round1(max4 - min4);
            if (pass <= 2 && spread > 1) continue;

            const fourRepeat = hasFoursomeFast(queue, i, j, k, l, windowSize, pairMeets, index);
            if (pass === 1 && fourRepeat) continue;

            const pairSum =
              pairMeets[i * windowSize + j] +
              pairMeets[i * windowSize + k] +
              pairMeets[i * windowSize + l] +
              pairMeets[j * windowSize + k] +
              pairMeets[j * windowSize + l] +
              pairMeets[k * windowSize + l];
            const basePenalty = (fourRepeat ? 5000 : 0) + pairSum * 150;
            const queueCost = i * 400 + j * 60 + k * 15 + l * 4;
            const idxArr = [i, j, k, l];

            for (let sIdx = 0; sIdx < 3; sIdx++) {
              const [c1, c2] = COMBOS[sIdx];
              const a = idxArr[c1[0]];
              const b = idxArr[c1[1]];
              const c = idxArr[c2[0]];
              const d = idxArr[c2[1]];

              const t1Dup = teamBlocked[a * windowSize + b] === 1;
              const t2Dup = teamBlocked[c * windowSize + d] === 1;
              if (pass === 1 && (t1Dup || t2Dup)) continue;

              const diff = round1(Math.abs(skills[a] + skills[b] - (skills[c] + skills[d])));
              const penalty = basePenalty + (t1Dup ? 15000 : 0) + (t2Dup ? 15000 : 0);

              if (pass === 1 && i === 0 && spread <= 1 && diff <= 0.5 && penalty === 0) {
                const t1: [T, T] = [queue[a], queue[b]];
                const t2: [T, T] = [queue[c], queue[d]];
                return {
                  players: [t1[0], t1[1], t2[0], t2[1]],
                  teams: [t1, t2],
                  diff,
                  indices: [i, j, k, l],
                  isDuplicate: false,
                  reasons: [],
                };
              }

              const score =
                (pass === 3 ? spread * 15000 : spread * 4000) +
                diff * 2000 +
                penalty +
                queueCost;

              if (score < bestScore) {
                bestScore = score;
                bestTuple = [i, j, k, l];
                bestSplitIdx = sIdx;
                bestDiff = diff;
              }
            }
          }
        }
      }
    }

    if (bestTuple) {
      const [c1, c2] = COMBOS[bestSplitIdx];
      const t1: [T, T] = [queue[bestTuple[c1[0]]], queue[bestTuple[c1[1]]]];
      const t2: [T, T] = [queue[bestTuple[c2[0]]], queue[bestTuple[c2[1]]]];
      const reasons = getDuplicateReasonsFromIndex(t1, t2, index);
      return {
        players: [t1[0], t1[1], t2[0], t2[1]],
        teams: [t1, t2],
        diff: bestDiff,
        indices: bestTuple,
        isDuplicate: reasons.length > 0,
        reasons,
      };
    }
  }

  return null;
}

/**
 * Extracts the single best 4-player match from the waiting queue according to `mode`.
 * Operates strictly on precomputed O(1) lookup tables within a bounded candidate window (<= 16-20 players).
 */
export function extractBestMatch<T extends Player>(
  queue: T[],
  history: MatchHistory[] | HistoryIndex = [],
  targetDate: Date = new Date(),
  mode: MatchMode = 'smart'
): ExtractedMatch<T> | null {
  if (!queue || queue.length < 4) return null;

  const normalizedMode = normalizeMatchMode(mode);
  if (normalizedMode === 'manual') return null;

  const index = Array.isArray(history) ? buildHistoryIndex(history, targetDate) : history;

  if (normalizedMode === 'random') {
    return extractRandomMatch(queue, index);
  }

  if (normalizedMode === 'similar-skill') {
    return extractSimilarSkillMatch(queue, index);
  }

  // Modes: smart, balanced, skill-gap
  const windowSize = Math.min(queue.length, 16);
  const maxI = Math.min(windowSize - 3, 5);
  const { skills, teamBlocked, pairMeets } = buildWindowTables(queue, windowSize, index);

  for (const strict of [true, false]) {
    let bestScore = Number.POSITIVE_INFINITY;
    let bestTuple: [number, number, number, number] | null = null;
    let bestSplitIdx = 0;
    let bestDiff = 0;

    for (let i = 0; i < maxI; i++) {
      const jMax = Math.min(windowSize - 2, i + 6);
      for (let j = i + 1; j < jMax; j++) {
        const kMax = Math.min(windowSize - 1, j + 6);
        for (let k = j + 1; k < kMax; k++) {
          const lMax = Math.min(windowSize, k + 6);
          for (let l = k + 1; l < lMax; l++) {
            const fourRepeat = hasFoursomeFast(queue, i, j, k, l, windowSize, pairMeets, index);
            if (strict && fourRepeat) continue;

            const pairSum =
              pairMeets[i * windowSize + j] +
              pairMeets[i * windowSize + k] +
              pairMeets[i * windowSize + l] +
              pairMeets[j * windowSize + k] +
              pairMeets[j * windowSize + l] +
              pairMeets[k * windowSize + l];
            const basePenalty = (fourRepeat ? 5000 : 0) + pairSum * 150;
            const queueCost = i * 600 + j * 80 + k * 20 + l * 5;
            const idxArr = [i, j, k, l];

            for (let sIdx = 0; sIdx < 3; sIdx++) {
              const [c1, c2] = COMBOS[sIdx];
              const a = idxArr[c1[0]];
              const b = idxArr[c1[1]];
              const c = idxArr[c2[0]];
              const d = idxArr[c2[1]];

              const t1Dup = teamBlocked[a * windowSize + b] === 1;
              const t2Dup = teamBlocked[c * windowSize + d] === 1;
              if (strict && (t1Dup || t2Dup)) continue;

              const s1a = skills[a];
              const s1b = skills[b];
              const s2a = skills[c];
              const s2b = skills[d];

              const d1 = Math.abs(s1a - s1b);
              const d2 = Math.abs(s2a - s2b);
              const matchDiff = round1(Math.abs(s1a + s1b - (s2a + s2b)));
              const penalty = basePenalty + (t1Dup ? 15000 : 0) + (t2Dup ? 15000 : 0);

              let score: number;
              if (normalizedMode === 'smart') {
                if (strict && i === 0 && d1 <= 2 && d2 <= 2 && matchDiff <= 1 && penalty === 0) {
                  const t1: [T, T] = [queue[a], queue[b]];
                  const t2: [T, T] = [queue[c], queue[d]];
                  return {
                    players: [t1[0], t1[1], t2[0], t2[1]],
                    teams: [t1, t2],
                    diff: matchDiff,
                    indices: [i, j, k, l],
                    isDuplicate: false,
                    reasons: [],
                  };
                }
                score =
                  matchDiff * 10000 +
                  (d1 > 2 ? 4000 : 0) +
                  (d2 > 2 ? 4000 : 0) +
                  penalty +
                  queueCost;
              } else if (normalizedMode === 'balanced') {
                if (strict && i === 0 && matchDiff === 0 && penalty === 0) {
                  const t1: [T, T] = [queue[a], queue[b]];
                  const t2: [T, T] = [queue[c], queue[d]];
                  return {
                    players: [t1[0], t1[1], t2[0], t2[1]],
                    teams: [t1, t2],
                    diff: matchDiff,
                    indices: [i, j, k, l],
                    isDuplicate: false,
                    reasons: [],
                  };
                }
                score = matchDiff * 12000 + penalty + queueCost;
              } else {
                // skill-gap: pair strong+weak vs strong+weak (balanced totals, maximized intra-team mix)
                if (strict && i === 0 && matchDiff <= 0.5 && d1 >= 1.5 && d2 >= 1.5 && penalty === 0) {
                  const t1: [T, T] = [queue[a], queue[b]];
                  const t2: [T, T] = [queue[c], queue[d]];
                  return {
                    players: [t1[0], t1[1], t2[0], t2[1]],
                    teams: [t1, t2],
                    diff: matchDiff,
                    indices: [i, j, k, l],
                    isDuplicate: false,
                    reasons: [],
                  };
                }
                const mixBonus = Math.min(d1, 3) * 1500 + Math.min(d2, 3) * 1500;
                const flatTeamPenalty = (d1 < 0.5 ? 2500 : 0) + (d2 < 0.5 ? 2500 : 0);
                score =
                  matchDiff * 10000 +
                  flatTeamPenalty -
                  mixBonus +
                  penalty +
                  queueCost;
              }

              if (score < bestScore) {
                bestScore = score;
                bestTuple = [i, j, k, l];
                bestSplitIdx = sIdx;
                bestDiff = matchDiff;
              }
            }
          }
        }
      }
    }

    if (bestTuple) {
      const [c1, c2] = COMBOS[bestSplitIdx];
      const t1: [T, T] = [queue[bestTuple[c1[0]]], queue[bestTuple[c1[1]]]];
      const t2: [T, T] = [queue[bestTuple[c2[0]]], queue[bestTuple[c2[1]]]];
      const reasons = getDuplicateReasonsFromIndex(t1, t2, index);
      return {
        players: [t1[0], t1[1], t2[0], t2[1]],
        teams: [t1, t2],
        diff: bestDiff,
        indices: bestTuple,
        isDuplicate: reasons.length > 0,
        reasons,
      };
    }
  }

  return null;
}

export function predictNextMatches<T extends Player>(
  queue: T[],
  history: MatchHistory[] = [],
  targetDate: Date = new Date(),
  mode: MatchMode = 'smart',
  maxMatches = 25
): Array<ExtractedMatch<T>> {
  const normalizedMode = normalizeMatchMode(mode);
  if (normalizedMode === 'manual') return [];

  const workingQueue = queue.filter((p) => !isPlayerPaused(p));
  if (workingQueue.length < 4) return [];

  const workingIndex = buildHistoryIndex(history, targetDate);
  const predicted: Array<ExtractedMatch<T>> = [];

  while (workingQueue.length >= 4 && predicted.length < maxMatches) {
    const match = extractBestMatch(workingQueue, workingIndex, targetDate, normalizedMode);
    if (!match) break;

    predicted.push(match);
    addMatchToHistoryIndex(
      workingIndex,
      [match.teams[0][0].id, match.teams[0][1].id],
      [match.teams[1][0].id, match.teams[1][1].id]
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
    });

    addMatchToHistoryIndex(index, [p1.id, p2.id], [p3.id, p4.id]);
  }

  return { resolved, usedPlayerIds };
}

/**
 * Single Source of Truth preview generator used by both /api/state and lib/autoMatch.ts.
 * Includes resolved manual previews first, followed by mode-generated matches for remaining active players.
 * In `manual` mode, auto-generation returns [] (only pinned manual previews remain).
 */
export function generatePreviewQueue(
  waiting: WaitingPlayer[],
  manualPreviews: Array<ManualPreviewRow | PreviewMatch> = [],
  matchMode: MatchMode = 'smart',
  history: MatchHistory[] = [],
  targetDate: Date = new Date()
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

  while (workingQueue.length >= 4 && previews.length < manualResolved.length + maxAutoMatches) {
    const match = extractBestMatch(workingQueue, workingIndex, targetDate, normalizedMode);
    if (!match) break;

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
    });

    addMatchToHistoryIndex(workingIndex, [t1[0].id, t1[1].id], [t2[0].id, t2[1].id]);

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
