export function normalizePlayerName(name?: string | null): string {
  return String(name ?? '')
    .replace(/\s*\(พัก\)\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Strips Thai tone marks & diacritics for typo-tolerant matching
 * (e.g. "ตนงิว" closely matches "ต้นงิ้ว").
 */
export function stripThaiMarks(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function diceBigram(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const mapA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    mapA.set(bg, (mapA.get(bg) ?? 0) + 1);
  }
  let matches = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const cnt = mapA.get(bg) ?? 0;
    if (cnt > 0) {
      matches++;
      mapA.set(bg, cnt - 1);
    }
  }
  return (2 * matches) / (a.length - 1 + (b.length - 1));
}

export type NameMatchType = 'exact_id' | 'exact_name' | 'contains' | 'similar';

export function computeNameSimilarity(rawQuery: string, rawCandidate: string): number {
  const q = normalizePlayerName(rawQuery);
  const c = normalizePlayerName(rawCandidate);
  if (!q || !c) return 0;
  if (q === c) return 1;

  const qBase = stripThaiMarks(q);
  const cBase = stripThaiMarks(c);
  if (qBase && qBase === cBase) return 0.96;

  if (c.startsWith(q) || (qBase.length >= 2 && cBase.startsWith(qBase))) return 0.88;
  if (c.includes(q) || (qBase.length >= 2 && cBase.includes(qBase))) return 0.78;
  if (q.includes(c) && c.length >= 2) return 0.72;

  const maxLen = Math.max(qBase.length, cBase.length);
  if (maxLen === 0) return 0;
  const dist = levenshtein(qBase, cBase);
  const levSim = Math.max(0, 1 - dist / maxLen);
  const bgSim = diceBigram(qBase, cBase);
  return Math.max(levSim, (levSim + bgSim) / 2);
}

export function classifyPlayerMatch(
  rawQuery: string,
  candidateId: string,
  candidateName: string
): { matchType: NameMatchType; similarity: number } | null {
  const q = rawQuery.trim();
  const qNorm = normalizePlayerName(q);
  if (!qNorm) return null;

  const cid = String(candidateId || '').trim();
  if (cid && cid.toLowerCase() === q.toLowerCase()) {
    return { matchType: 'exact_id', similarity: 1 };
  }

  const cNorm = normalizePlayerName(candidateName);
  if (cNorm === qNorm) {
    return { matchType: 'exact_name', similarity: 1 };
  }

  // Partial ID match for numeric queries (>= 2 digits)
  if (/^\d{2,}$/.test(q) && cid.includes(q)) {
    return { matchType: 'contains', similarity: cid.startsWith(q) ? 0.9 : 0.78 };
  }

  const sim = computeNameSimilarity(q, candidateName);
  if (sim >= 0.78) {
    return { matchType: 'contains', similarity: sim };
  }
  const minThreshold = qNorm.length <= 2 ? 0.65 : 0.48;
  if (sim >= minThreshold) {
    return { matchType: 'similar', similarity: sim };
  }
  return null;
}
