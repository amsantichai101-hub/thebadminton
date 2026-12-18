import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { classifyPlayerMatch, type NameMatchType } from '@/lib/nameMatch';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { formatBangkokMinuteKey, getBangkokDayRange, isValidDateStr } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const PAGE_SIZE = 1000;
const MAX_PAGES = 10;
const REGISTRY_CHUNK_SIZE = 200;

type RegistryRow = {
  id: string;
  name?: string | null;
  latest_skill?: number | null;
  last_seen?: string | null;
  total_visits?: number | null;
  type?: string | null;
};

type LogMiniRow = {
  ts: string;
  action?: string | null;
  court?: string | null;
  player_id?: string | null;
  player_name?: string | null;
  skill?: number | null;
  match_group?: string | null;
};

function sanitizeQueryInput(raw: string): string {
  // Strip PostgREST control characters and excessive length
  return raw.replace(/[,()."'`\\]/g, '').trim().slice(0, 80);
}

function escapeLikePattern(value: string): string {
  return value.replace(/[%_]/g, (ch) => `\\${ch}`);
}

function mapDisplaySkill(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.max(1, Math.min(5, Math.ceil(num)));
}

function resolvePlayerType(id: string, regType?: string | null): 'Emp' | 'Guest' {
  if (regType === 'Guest') return 'Guest';
  if (regType === 'Emp') return 'Emp';
  return id.startsWith('9') && id.length >= 8 ? 'Guest' : 'Emp';
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawQuery = searchParams.get('q');
    const dateParam = searchParams.get('date');

    const s = requireSupabaseAdmin();

    // When no ?q is given, return registered players for Admin daily export
    if (!rawQuery || !rawQuery.trim()) {
      const isAdmin = await isAdminRequest(req);
      if (!isAdmin) {
        return NextResponse.json(
          { found: false, error: 'UNAUTHORIZED', message: 'ต้องเข้าสู่ระบบแอดมินก่อน' },
          { status: 401 }
        );
      }

      if (isValidDateStr(dateParam)) {
        const { startIso, endIso } = getBangkokDayRange(dateParam);

        // Fetch players from BOTH player_registry (last_seen on that day) AND match_logs (appeared on that day)
        const [regRes, logs] = await Promise.all([
          s
            .from('player_registry')
            .select('id, name, latest_skill, last_seen, total_visits, type')
            .gte('last_seen', startIso)
            .lte('last_seen', endIso)
            .order('last_seen', { ascending: false })
            .limit(500),
          (async () => {
            const collected: LogMiniRow[] = [];
            for (let page = 0; page < MAX_PAGES; page++) {
              const from = page * PAGE_SIZE;
              const to = from + PAGE_SIZE - 1;
              const { data, error } = await s
                .from('match_logs')
                .select('ts, action, court, player_id, player_name, skill, match_group')
                .gte('ts', startIso)
                .lte('ts', endIso)
                .order('ts', { ascending: true })
                .range(from, to);

              if (error) throw error;
              if (!data || data.length === 0) break;
              collected.push(...(data as LogMiniRow[]));
              if (data.length < PAGE_SIZE) break;
            }
            return collected;
          })(),
        ]);

        if (regRes.error) {
          return NextResponse.json({ found: false, error: regRes.error.message }, { status: 500 });
        }

        const regById = new Map<string, RegistryRow>();
        for (const r of (regRes.data || []) as RegistryRow[]) {
          const id = String(r.id ?? '').trim();
          if (id) regById.set(id, r);
        }

        type LogStats = {
          name: string;
          skill: number | null;
          firstSeen: string;
          lastSeen: string;
          endCount: number;
          startKeys: Set<string>;
        };
        const logStatsById = new Map<string, LogStats>();

        for (const l of logs) {
          const pid = String(l.player_id ?? '').trim();
          if (!pid) continue;

          const actionStr = String(l.action || '');
          const isEnd = actionStr.toLowerCase().includes('end') || actionStr.includes('จบ');
          const isStart = actionStr.toLowerCase().includes('start') || actionStr.includes('ลงสนาม');

          let st = logStatsById.get(pid);
          if (!st) {
            st = {
              name: String(l.player_name ?? '').trim(),
              skill: null,
              firstSeen: l.ts,
              lastSeen: l.ts,
              endCount: 0,
              startKeys: new Set<string>(),
            };
            logStatsById.set(pid, st);
          } else {
            if (l.player_name && String(l.player_name).trim()) {
              st.name = String(l.player_name).trim();
            }
            if (l.ts > st.lastSeen) st.lastSeen = l.ts;
          }

          if (l.skill !== null && l.skill !== undefined) {
            const num = Number(l.skill);
            if (Number.isFinite(num) && num > 0) st.skill = num;
          }
          if (isEnd) {
            st.endCount++;
          } else if (isStart) {
            const mKey = l.match_group
              ? String(l.match_group)
              : `${l.court || ''}_${formatBangkokMinuteKey(l.ts)}`;
            st.startKeys.add(mKey);
          }
        }

        // Enrich any historical log-only players from player_registry
        const missingRegIds = Array.from(logStatsById.keys()).filter((id) => !regById.has(id));
        for (let i = 0; i < missingRegIds.length; i += REGISTRY_CHUNK_SIZE) {
          const chunk = missingRegIds.slice(i, i + REGISTRY_CHUNK_SIZE);
          const { data: extraRows, error: extraErr } = await s
            .from('player_registry')
            .select('id, name, latest_skill, last_seen, total_visits, type')
            .in('id', chunk);

          if (extraErr) throw extraErr;
          for (const r of (extraRows || []) as RegistryRow[]) {
            const id = String(r.id ?? '').trim();
            if (id) regById.set(id, r);
          }
        }

        const allIds = Array.from(new Set([...regById.keys(), ...logStatsById.keys()]));
        const merged = allIds
          .map((id) => {
            const reg = regById.get(id);
            const st = logStatsById.get(id);
            const rawSkill = reg?.latest_skill ?? st?.skill ?? null;
            const displaySkill = mapDisplaySkill(rawSkill);
            const firstSeen = st?.firstSeen ?? reg?.last_seen ?? null;
            const lastSeen = st?.lastSeen ?? reg?.last_seen ?? null;
            const matchesToday = st
              ? st.endCount > 0
                ? st.endCount
                : st.startKeys.size
              : 0;

            return {
              id,
              name: String(reg?.name || st?.name || '-').trim() || '-',
              latest_skill: rawSkill !== null ? Number(rawSkill) : null,
              displaySkill,
              last_seen: lastSeen,
              first_seen: firstSeen,
              total_visits: Number(reg?.total_visits ?? 0),
              matches_today: matchesToday,
              type: resolvePlayerType(id, reg?.type),
            };
          })
          .sort((a, b) => {
            const fa = a.first_seen || '';
            const fb = b.first_seen || '';
            return fa.localeCompare(fb) || a.id.localeCompare(b.id);
          });

        return NextResponse.json({
          found: merged.length > 0,
          list: merged,
          data: merged,
        });
      }

      // No date filter: return latest 500 from player_registry with displaySkill included
      const { data, error } = await s
        .from('player_registry')
        .select('id, name, latest_skill, last_seen, total_visits, type')
        .order('last_seen', { ascending: false })
        .limit(500);

      if (error) {
        return NextResponse.json({ found: false, error: error.message }, { status: 500 });
      }

      const rows = ((data || []) as RegistryRow[]).map((r) => ({
        id: r.id,
        name: r.name || '-',
        latest_skill: r.latest_skill != null ? Number(r.latest_skill) : null,
        displaySkill: mapDisplaySkill(r.latest_skill),
        last_seen: r.last_seen ?? null,
        first_seen: r.last_seen ?? null,
        total_visits: Number(r.total_visits ?? 0),
        matches_today: 0,
        type: resolvePlayerType(String(r.id), r.type),
      }));

      return NextResponse.json({
        found: rows.length > 0,
        list: rows,
        data: rows,
      });
    }

    const cleanQuery = sanitizeQueryInput(rawQuery);
    if (!cleanQuery) {
      return NextResponse.json({ found: false, list: [], data: [] });
    }

    const smartMode = searchParams.get('smart') === '1';
    const escapedLike = escapeLikePattern(cleanQuery);

    // Query exact ID, substring name match, active presence, and (when smart=1) recent registry for fuzzy matching
    const [exactRes, nameRes, activeCourtsRes, waitingRes, pendingRes, recentRegRes] =
      await Promise.all([
        s
          .from('player_registry')
          .select('id, name, latest_skill, last_seen, total_visits, type')
          .eq('id', cleanQuery)
          .limit(5),
        s
          .from('player_registry')
          .select('id, name, latest_skill, last_seen, total_visits, type')
          .ilike('name', `%${escapedLike}%`)
          .order('last_seen', { ascending: false })
          .limit(20),
        s
          .from('active_courts')
          .select('court, p1_id, p2_id, p3_id, p4_id'),
        s.from('player_queue').select('id, name, skill'),
        s.from('pending_queue').select('id, name, skill'),
        smartMode
          ? s
              .from('player_registry')
              .select('id, name, latest_skill, last_seen, total_visits, type')
              .order('last_seen', { ascending: false })
              .limit(450)
          : Promise.resolve({ data: [] as RegistryRow[], error: null }),
      ]);

    if (exactRes.error) throw exactRes.error;
    if (nameRes.error) throw nameRes.error;
    if (activeCourtsRes.error) throw activeCourtsRes.error;
    if (waitingRes.error) throw waitingRes.error;
    if (pendingRes.error) throw pendingRes.error;
    if (recentRegRes.error) throw recentRegRes.error;

    // Map live status for every active player today
    const activeStatusById = new Map<string, { status: 'playing' | 'waiting' | 'pending'; court?: string }>();
    for (const c of activeCourtsRes.data || []) {
      for (const pid of [c.p1_id, c.p2_id, c.p3_id, c.p4_id]) {
        if (pid) {
          activeStatusById.set(String(pid).trim(), {
            status: 'playing',
            court: String(c.court || ''),
          });
        }
      }
    }
    for (const w of waitingRes.data || []) {
      const pid = String(w.id || '').trim();
      if (pid && !activeStatusById.has(pid)) {
        activeStatusById.set(pid, { status: 'waiting' });
      }
    }
    for (const pd of pendingRes.data || []) {
      const pid = String(pd.id || '').trim();
      if (pid && !activeStatusById.has(pid)) {
        activeStatusById.set(pid, { status: 'pending' });
      }
    }

    const poolById = new Map<string, RegistryRow>();
    for (const row of [
      ...(exactRes.data || []),
      ...(nameRes.data || []),
      ...((recentRegRes.data || []) as RegistryRow[]),
    ] as RegistryRow[]) {
      const rid = String(row.id ?? '').trim();
      if (!rid || poolById.has(rid)) continue;
      poolById.set(rid, row);
    }

    // Also include anyone currently in waiting/pending even if missing from top 450 registry
    for (const qRow of [...(waitingRes.data || []), ...(pendingRes.data || [])]) {
      const rid = String(qRow.id ?? '').trim();
      if (!rid || poolById.has(rid)) continue;
      poolById.set(rid, {
        id: rid,
        name: String(qRow.name ?? rid),
        latest_skill: qRow.skill != null ? Number(qRow.skill) : 2,
        last_seen: new Date().toISOString(),
        total_visits: 0,
        type: resolvePlayerType(rid),
      });
    }

    type RankedMatch = {
      row: RegistryRow;
      matchType: NameMatchType;
      similarity: number;
      activeStatus: 'playing' | 'waiting' | 'pending' | null;
      activeCourt?: string;
    };

    const ranked: RankedMatch[] = [];
    for (const row of poolById.values()) {
      const cls = classifyPlayerMatch(cleanQuery, row.id, String(row.name || ''));
      if (!cls) continue;
      const live = activeStatusById.get(row.id);
      ranked.push({
        row,
        matchType: cls.matchType,
        similarity: cls.similarity,
        activeStatus: live?.status ?? null,
        activeCourt: live?.court,
      });
    }

    const typePriority: Record<NameMatchType, number> = {
      exact_id: 4,
      exact_name: 3,
      contains: 2,
      similar: 1,
    };

    ranked.sort((a, b) => {
      const tp = typePriority[b.matchType] - typePriority[a.matchType];
      if (tp !== 0) return tp;
      if (Math.abs(b.similarity - a.similarity) > 0.01) return b.similarity - a.similarity;
      // Prefer currently active players, then most recently seen
      const actA = a.activeStatus ? 1 : 0;
      const actB = b.activeStatus ? 1 : 0;
      if (actB !== actA) return actB - actA;
      return String(b.row.last_seen || '').localeCompare(String(a.row.last_seen || ''));
    });

    const topMatches = ranked.slice(0, 15);
    const match = topMatches[0];
    if (match) {
      const list = topMatches.map((item) => ({
        id: item.row.id,
        name: item.row.name,
        skill: Number(item.row.latest_skill ?? 2),
        displaySkill: mapDisplaySkill(item.row.latest_skill ?? 2),
        lastSeen: item.row.last_seen,
        totalVisits: Number(item.row.total_visits ?? 0),
        type: resolvePlayerType(String(item.row.id), item.row.type),
        matchType: item.matchType,
        similarity: Math.round(item.similarity * 100) / 100,
        activeStatus: item.activeStatus,
        activeCourt: item.activeCourt,
      }));

      return NextResponse.json({
        found: true,
        exactMatch: match.matchType === 'exact_id' || match.matchType === 'exact_name',
        id: match.row.id,
        name: match.row.name,
        skill: Number(match.row.latest_skill ?? 2),
        displaySkill: mapDisplaySkill(match.row.latest_skill ?? 2),
        lastSeen: match.row.last_seen,
        totalVisits: Number(match.row.total_visits ?? 0),
        type: resolvePlayerType(String(match.row.id), match.row.type),
        activeStatus: match.activeStatus,
        activeCourt: match.activeCourt,
        list,
        data: list,
      });
    }

    return NextResponse.json({ found: false, exactMatch: false, list: [], data: [] });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lookup failed';
    return NextResponse.json({ found: false, error: message }, { status: 500 });
  }
}
