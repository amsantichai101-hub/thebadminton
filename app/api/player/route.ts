import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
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
      return NextResponse.json({ found: false });
    }

    // Two parameterized queries instead of interpolating into .or(...) prevents PostgREST filter injection
    const escapedLike = escapeLikePattern(cleanQuery);
    const [exactRes, nameRes] = await Promise.all([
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
        .limit(15),
    ]);

    if (exactRes.error) throw exactRes.error;
    if (nameRes.error) throw nameRes.error;

    const seenIds = new Set<string>();
    const combinedMatches: RegistryRow[] = [];
    for (const row of [...(exactRes.data || []), ...(nameRes.data || [])] as RegistryRow[]) {
      const rid = String(row.id ?? '').trim();
      if (!rid || seenIds.has(rid)) continue;
      seenIds.add(rid);
      combinedMatches.push(row);
    }

    const match = combinedMatches[0];
    if (match) {
      const list = combinedMatches.map((m) => ({
        id: m.id,
        name: m.name,
        skill: Number(m.latest_skill ?? 2),
        displaySkill: mapDisplaySkill(m.latest_skill ?? 2),
        lastSeen: m.last_seen,
        totalVisits: Number(m.total_visits ?? 0),
        type: m.type || 'Emp',
      }));

      return NextResponse.json({
        found: true,
        id: match.id,
        name: match.name,
        skill: Number(match.latest_skill ?? 2),
        displaySkill: mapDisplaySkill(match.latest_skill ?? 2),
        lastSeen: match.last_seen,
        totalVisits: Number(match.total_visits ?? 0),
        type: match.type || 'Emp',
        list,
        data: list,
      });
    }

    return NextResponse.json({ found: false });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lookup failed';
    return NextResponse.json({ found: false, error: message }, { status: 500 });
  }
}
