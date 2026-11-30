export type Player = {
  id: string;
  name: string;
  skill: number;
  timestamp?: string;
  type?: string;
  playCount?: number;
};

export type MatchHistory = {
  t1: string[];
  t2: string[];
  playedAt?: string; // ต้องมีเพื่อ filter log ของวันปัจจุบัน
  created_at?: string;
  timestamp?: string;
};

// 🟢 1. แก้ไขตรงนี้ให้ export และรองรับ Type ยืดหยุ่นเพื่อกันบั๊กเปรียบเทียบ ID
export function normalizeIds(ids: any[]) {
  if (!ids) return [];
  return [...ids].map(String).sort();
}

function isSameTeam(teamA: any[], teamB: any[]) {
  if (!teamA || !teamB) return false;
  if (teamA.length !== teamB.length) return false;
  const a = normalizeIds(teamA);
  const b = normalizeIds(teamB);
  return a[0] === b[0] && a[1] === b[1];
}

// เช็คว่า 2 คนนี้เคยอยู่ใน match เดียวกันไหม (ไม่ว่าจะทีมเดียวกันหรือฝั่งตรงข้าม)
function playedTogether(id1: string, id2: string, historyMatch: MatchHistory) {
  const allPlayers = [...(historyMatch.t1 || []), ...(historyMatch.t2 || [])];
  return allPlayers.map(String).includes(String(id1)) && allPlayers.map(String).includes(String(id2));
}

// เช็คว่าเป็นวันเดียวกับวันที่รันอยู่หรือไม่
function isSameLocalDay(dateStr: string, targetDate = new Date()) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return true; // ถ้ารูปแบบวันที่ไม่ตรง ให้อनुโลมให้ก่อน
  return (
    d.getFullYear() === targetDate.getFullYear() &&
    d.getMonth() === targetDate.getMonth() &&
    d.getDate() === targetDate.getDate()
  );
}

// ใช้เฉพาะ log ของ "วันนี้"
function getTodayRecentHistory(
  history: any[],
  targetDate = new Date(),
  limit = 50 
) {
  if (!history) return [];
  return [...history]
    .filter((h) => {
      const dateStr = h.playedAt || h.created_at || h.timestamp;
      if (!dateStr) return true;
      return isSameLocalDay(dateStr, targetDate);
    })
    .sort((a, b) => {
      const dateA = a.playedAt || a.created_at || a.timestamp;
      const dateB = b.playedAt || b.created_at || b.timestamp;
      const ta = dateA ? new Date(dateA).getTime() : 0;
      const tb = dateB ? new Date(dateB).getTime() : 0;
      return tb - ta; // ล่าสุดก่อน
    })
    .slice(0, limit);
}

// เช็ค exact match ว่า 2 ทีมนี้ตรงกับ match เก่าหรือไม่ (สลับฝั่งได้)
function isExactSameMatch(t1Ids: string[], t2Ids: string[], h: MatchHistory) {
  if (!h.t1 || !h.t2) return false;
  return (
    (isSameTeam(h.t1, t1Ids) && isSameTeam(h.t2, t2Ids)) ||
    (isSameTeam(h.t1, t2Ids) && isSameTeam(h.t2, t1Ids))
  );
}

// เช็คว่าเป็น "4 คนชุดเดิม" หรือไม่ แม้จะสลับทีม
function isSameFourPlayers(t1Ids: string[], t2Ids: string[], h: MatchHistory) {
  if (!h.t1 || !h.t2) return false;
  const current = normalizeIds([...t1Ids, ...t2Ids]);
  const oldMatch = normalizeIds([...h.t1, ...h.t2]);

  return current.length === oldMatch.length && current.every((id, idx) => id === oldMatch[idx]);
}

/**
 * HARD BLOCK:
 * - ถ้าทีมเดิมซ้ำ -> block
 * - ถ้า exact match เดิม -> block
 * - ถ้า 4 คนเดิมทั้งชุด -> block
 *
 * ใช้เฉพาะ log ของวันปัจจุบัน
 */
function isBlockedByHistory(
  t1: Player[],
  t2: Player[],
  history: MatchHistory[],
  targetDate = new Date()
) {
  const todayHistory = getTodayRecentHistory(history, targetDate, 50);
  if (todayHistory.length === 0) return false;

  const t1Ids = [t1[0].id, t1[1].id];
  const t2Ids = [t2[0].id, t2[1].id];

  for (const h of todayHistory) {
    const team1Duplicate = isSameTeam(h.t1, t1Ids) || isSameTeam(h.t2, t1Ids);
    const team2Duplicate = isSameTeam(h.t1, t2Ids) || isSameTeam(h.t2, t2Ids);
    const exactSameMatch = isExactSameMatch(t1Ids, t2Ids, h);
    const sameFourPlayers = isSameFourPlayers(t1Ids, t2Ids, h);

    if (team1Duplicate || team2Duplicate || exactSameMatch || sameFourPlayers) {
      return true;
    }
  }

  return false;
}

/**
 * วิเคราะห์และคืนค่า "เหตุผลที่ซ้ำ" เพื่อเอาไปโชว์ให้ Admin ดูหน้า UI
 */
export function getDuplicateReasons(
  t1: any[],
  t2: any[],
  history: MatchHistory[],
  targetDate = new Date()
): string[] {
  const todayHistory = getTodayRecentHistory(history, targetDate, 50);
  if (todayHistory.length === 0) return [];

  // แปลงชื่อฟิลด์หรือดึง id ออกมาให้ชัวร์
  const getPlayerId = (p: any) => (typeof p === 'object' && p !== null && 'id' in p ? p.id : p);
  
  const t1Ids = [getPlayerId(t1[0]), getPlayerId(t1[1])];
  const t2Ids = [getPlayerId(t2[0]), getPlayerId(t2[1])];
  
  const reasons = new Set<string>();

  for (const h of todayHistory) {
    const team1Duplicate = isSameTeam(h.t1, t1Ids) || isSameTeam(h.t2, t1Ids);
    const team2Duplicate = isSameTeam(h.t1, t2Ids) || isSameTeam(h.t2, t2Ids);
    const exactSameMatch = isExactSameMatch(t1Ids, t2Ids, h);
    const sameFourPlayers = isSameFourPlayers(t1Ids, t2Ids, h);

    const getPlayerName = (p: any) => (typeof p === 'object' && p !== null && 'name' in p ? p.name : 'ผู้เล่น');

    if (exactSameMatch) {
      reasons.add("ซ้ำแบบ 4 คนเดิมเป๊ะ (ทีมเดิมเจอทีมเดิม)");
    } else if (team1Duplicate) {
      reasons.add(`ซ้ำคู่เดิม (${getPlayerName(t1[0])} คู่ ${getPlayerName(t1[1])})`);
    } else if (team2Duplicate) {
      reasons.add(`ซ้ำคู่เดิม (${getPlayerName(t2[0])} คู่ ${getPlayerName(t2[1])})`);
    } else if (sameFourPlayers) {
      reasons.add("ซ้ำกลุ่ม 4 คนเดิม (แค่สลับคู่)");
    }
  }

  return Array.from(reasons);
}

/**
 * คำนวณค่า Penalty ของคู่เล่น
 * ยิ่ง Penalty สูง ยิ่งไม่ควรเลือก (เพราะเคยเจอกันบ่อยแล้ว)
 */
function checkHistoryPenalty(
  t1: Player[],
  t2: Player[],
  history: MatchHistory[],
  targetDate = new Date()
): number {
  const recentHistory = getTodayRecentHistory(history, targetDate, 50); 
  if (recentHistory.length === 0) return 0;

  let penalty = 0;
  const currentMatchPlayers = [...t1, ...t2];

  // เก็บ ID ของผู้เล่นในปัจจุบัน
  const currentIds = normalizeIds(currentMatchPlayers.map(p => p.id));

  for (const h of recentHistory) {
    if (!h.t1 || !h.t2) continue;
    const historyPlayers = normalizeIds([...h.t1, ...h.t2]);
    
    // นับจำนวนคนที่เคยเจอกันมาก่อนในแมตช์นี้
    let meetCount = 0;
    for (const pid of currentIds) {
      if (historyPlayers.includes(pid)) {
        meetCount++;
      }
    }

    if (meetCount >= 2) {
      if (meetCount === 2) penalty += 150;
      if (meetCount === 3) penalty += 400;
      if (meetCount === 4) penalty += 1200;
    }

    // Penalty พิเศษ: ทีมเดิม (ถ้าเคยอยู่ทีมเดียวกันเป๊ะๆ)
    const isSameTeam1 = isSameTeam(h.t1, [t1[0].id, t1[1].id]) || isSameTeam(h.t2, [t1[0].id, t1[1].id]);
    const isSameTeam2 = isSameTeam(h.t1, [t2[0].id, t2[1].id]) || isSameTeam(h.t2, [t2[0].id, t2[1].id]);
    
    if (isSameTeam1 || isSameTeam2) {
      penalty += 15000; 
    }
  }

  return penalty;
}

export function balanceTeams(
  players: Player[],
  history: MatchHistory[] = [],
  targetDate = new Date()
) {
  const combos = [
    { t1: [0, 1], t2: [2, 3] },
    { t1: [0, 2], t2: [1, 3] },
    { t1: [0, 3], t2: [1, 2] }
  ];

  let bestScore = Number.POSITIVE_INFINITY;
  let bestOrder = players;
  let bestDiff = 0;

  for (const c of combos) {
    const team1 = [players[c.t1[0]], players[c.t1[1]]];
    const team2 = [players[c.t2[0]], players[c.t2[1]]];

    // ✅ ถ้าซ้ำตามกติกา -> ทิ้ง candidate ทันที
    if (isBlockedByHistory(team1, team2, history, targetDate)) {
      continue;
    }

    const diff = Math.abs(
      (Number(team1[0].skill) + Number(team1[1].skill)) -
      (Number(team2[0].skill) + Number(team2[1].skill))
    );

    const penalty = checkHistoryPenalty(team1, team2, history, targetDate);
    const totalScore = diff * 10000 + penalty;

    if (totalScore < bestScore) {
      bestScore = totalScore;
      bestDiff = diff;
      bestOrder = [team1[0], team1[1], team2[0], team2[1]];
    }
  }

  // ถ้าโดน block หมดทุก combo -> fallback กลับไปใช้แบบเดิม (เพื่อไม่ให้ตัน)
  if (bestScore === Number.POSITIVE_INFINITY) {
    for (const c of combos) {
      const team1 = [players[c.t1[0]], players[c.t1[1]]];
      const team2 = [players[c.t2[0]], players[c.t2[1]]];

      const diff = Math.abs(
        (Number(team1[0].skill) + Number(team1[1].skill)) -
        (Number(team2[0].skill) + Number(team2[1].skill))
      );

      const penalty = checkHistoryPenalty(team1, team2, history, targetDate);
      const totalScore = diff * 10000 + penalty;

      if (totalScore < bestScore) {
        bestScore = totalScore;
        bestDiff = diff;
        bestOrder = [team1[0], team1[1], team2[0], team2[1]];
      }
    }
  }

  const finalT1 = [bestOrder[0], bestOrder[1]];
  const finalT2 = [bestOrder[2], bestOrder[3]];
  const reasons = getDuplicateReasons(finalT1, finalT2, history, targetDate);

  return { 
    diff: bestDiff, 
    teams: bestOrder,
    isDuplicate: reasons.length > 0,
    reasons: reasons
  };
}

export function extractBestMatch(
  queue: Player[],
  history: MatchHistory[] = [],
  targetDate = new Date()
) {
  if (queue.length < 4) return null;

  let bestFallback: any = null;
  let bestFallbackScore = Infinity;

  // PASS 1: Strict mode -> ห้ามซ้ำจริง
  for (let i = 0; i < queue.length - 3; i++) {
    for (let j = i + 1; j < Math.min(queue.length - 2, i + 6); j++) {
      for (let k = j + 1; k < Math.min(queue.length - 1, j + 6); k++) {
        for (let l = k + 1; l < Math.min(queue.length, k + 6); l++) {
          const p = [queue[i], queue[j], queue[k], queue[l]];

          const combos = [
            [[p[0], p[1]], [p[2], p[3]]],
            [[p[0], p[2]], [p[1], p[3]]],
            [[p[0], p[3]], [p[1], p[2]]]
          ];

          for (const [t1, t2] of combos) {
            // ✅ ถ้าซ้ำ -> ข้ามทันที
            if (isBlockedByHistory(t1, t2, history, targetDate)) {
              continue;
            }

            const d1 = Math.abs(t1[0].skill - t1[1].skill);
            const d2 = Math.abs(t2[0].skill - t2[1].skill);
            const matchDiff = Math.abs(
              (t1[0].skill + t1[1].skill) - (t2[0].skill + t2[1].skill)
            );
            const penalty = checkHistoryPenalty(t1, t2, history, targetDate);

            if (d1 <= 2 && d2 <= 2 && matchDiff <= 1 && penalty === 0) {
              const reasons = getDuplicateReasons(t1, t2, history, targetDate);
              return {
                players: p,
                teams: [t1, t2],
                diff: matchDiff,
                indices: [i, j, k, l],
                isDuplicate: reasons.length > 0,
                reasons: reasons
              };
            }

            const score =
              matchDiff * 10000 +
              (d1 > 2 ? 2000 : 0) +
              (d2 > 2 ? 2000 : 0) +
              penalty +
              (i + j + k + l);

            if (score < bestFallbackScore) {
              bestFallbackScore = score;
              const reasons = getDuplicateReasons(t1, t2, history, targetDate);
              bestFallback = {
                players: p,
                teams: [t1, t2],
                diff: matchDiff,
                indices: [i, j, k, l],
                isDuplicate: reasons.length > 0,
                reasons: reasons
              };
            }
          }
        }
      }
    }
  }

  if (bestFallback) return bestFallback;

  // PASS 2: Relaxed mode -> ถ้า strict ไม่มีทางจัดได้ ค่อยยอมซ้ำ
  bestFallback = null;
  bestFallbackScore = Infinity;

  for (let i = 0; i < queue.length - 3; i++) {
    for (let j = i + 1; j < Math.min(queue.length - 2, i + 6); j++) {
      for (let k = j + 1; k < Math.min(queue.length - 1, j + 6); k++) {
        for (let l = k + 1; l < Math.min(queue.length, k + 6); l++) {
          const p = [queue[i], queue[j], queue[k], queue[l]];

          const combos = [
            [[p[0], p[1]], [p[2], p[3]]],
            [[p[0], p[2]], [p[1], p[3]]],
            [[p[0], p[3]], [p[1], p[2]]]
          ];

          for (const [t1, t2] of combos) {
            const d1 = Math.abs(t1[0].skill - t1[1].skill);
            const d2 = Math.abs(t2[0].skill - t2[1].skill);
            const matchDiff = Math.abs(
              (t1[0].skill + t1[1].skill) - (t2[0].skill + t2[1].skill)
            );
            const penalty = checkHistoryPenalty(t1, t2, history, targetDate);

            const score =
              matchDiff * 10000 +
              (d1 > 2 ? 2000 : 0) +
              (d2 > 2 ? 2000 : 0) +
              penalty +
              (i + j + k + l);

            if (score < bestFallbackScore) {
              bestFallbackScore = score;
              const reasons = getDuplicateReasons(t1, t2, history, targetDate);
              bestFallback = {
                players: p,
                teams: [t1, t2],
                diff: matchDiff,
                indices: [i, j, k, l],
                isDuplicate: reasons.length > 0,
                reasons: reasons
              };
            }
          }
        }
      }
    }
  }

  if (bestFallback) {
    const reasons = getDuplicateReasons(bestFallback.teams[0], bestFallback.teams[1], history, targetDate);
    bestFallback.isDuplicate = reasons.length > 0;
    bestFallback.reasons = reasons;
  }

  return bestFallback;
}

// ✅ สำคัญ: preview หลายแมตช์ต้อง append log ชั่วคราว
export function predictNextMatches(
  queue: Player[],
  history: MatchHistory[] = [],
  targetDate = new Date()
) {
  let tempQueue = [...queue];
  let tempHistory = [...history];
  const predicted = [];

  while (tempQueue.length >= 4) {
    const match = extractBestMatch(tempQueue, tempHistory, targetDate);
    if (!match) break;

    predicted.push(match);

    // เพิ่ม match ที่เพิ่งจัดเข้า temp history ด้วย
    tempHistory = [
      {
        t1: [match.teams[0][0].id, match.teams[0][1].id],
        t2: [match.teams[1][0].id, match.teams[1][1].id],
        playedAt: new Date().toISOString()
      },
      ...tempHistory
    ];

    tempQueue = tempQueue.filter((_, idx) => !match.indices.includes(idx));
  }

  return predicted;
}

export function createMatchHistoryEntry(
  t1: string[],
  t2: string[],
  playedAt = new Date().toISOString()
): MatchHistory {
  return {
    t1,
    t2,
    playedAt
  };
}