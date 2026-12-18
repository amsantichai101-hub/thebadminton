import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import {
  formatBangkokMinuteKey,
  formatBangkokTime,
  getBangkokDateRange,
  getBangkokDateStr,
} from '@/lib/time';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
const REGISTRY_CHUNK_SIZE = 200;

type MatchLogRow = {
  ts: string;
  action?: string | null;
  court?: string | null;
  player_id?: string | null;
  player_name?: string | null;
  skill?: number | null;
  match_group?: string | null;
  duration?: number | null;
};

type RegistryLite = {
  id: string;
  name?: string | null;
  latest_skill?: number | null;
  type?: string | null;
};

type RegisteredPlayerReportRow = {
  id: string;
  name: string;
  skill: number | null;
  type: 'Emp' | 'Guest';
  firstTime: string;
  matchesPlayed: number;
  totalMinutes: number;
};

function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function mapDisplaySkill(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.max(1, Math.min(5, Math.ceil(num)));
}

function isStartAction(action?: string | null): boolean {
  const s = String(action || '');
  return s.toLowerCase().includes('start') || s.includes('ลงสนาม');
}

function isEndAction(action?: string | null): boolean {
  const s = String(action || '');
  return s.toLowerCase().includes('end') || s.includes('จบ');
}

function countUniqueMatches(logs: MatchLogRow[]): number {
  const keys = new Set<string>();
  for (const l of logs) {
    if (isStartAction(l.action)) {
      const key = l.match_group
        ? String(l.match_group)
        : `${l.court || ''}_${formatBangkokMinuteKey(l.ts)}`;
      keys.add(key);
    }
  }
  return keys.size;
}

function resolvePlayerType(id: string, regType?: string | null): 'Emp' | 'Guest' {
  if (regType === 'Guest') return 'Guest';
  if (regType === 'Emp') return 'Emp';
  return id.startsWith('9') && id.length >= 8 ? 'Guest' : 'Emp';
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get('date');
    const startDateParam = searchParams.get('startDate') || dateParam || getBangkokDateStr();
    const endDateParam = searchParams.get('endDate') || dateParam || startDateParam;
    const playerId = (searchParams.get('playerId') || '').trim();

    const { startIso, endIso } = getBangkokDateRange(startDateParam, endDateParam);
    const s = requireSupabaseAdmin();

    // Fast public path for an individual player's Profile history (today + cumulative lifetime stats)
    if (playerId) {
      const [todayRes, regRes, allPlayerLogs] = await Promise.all([
        s
          .from('match_logs')
          .select('ts, action, court, player_id, player_name, skill, duration, match_group')
          .eq('player_id', playerId)
          .gte('ts', startIso)
          .lte('ts', endIso)
          .order('ts', { ascending: true })
          .limit(500),
        s
          .from('player_registry')
          .select('id, name, latest_skill, total_visits, type')
          .eq('id', playerId)
          .maybeSingle(),
        (async () => {
          const collected: MatchLogRow[] = [];
          for (let page = 0; page < 10; page++) {
            const from = page * PAGE_SIZE;
            const to = from + PAGE_SIZE - 1;
            const { data: rows, error: rowsErr } = await s
              .from('match_logs')
              .select('ts, action, court, match_group, duration')
              .eq('player_id', playerId)
              .order('ts', { ascending: true })
              .range(from, to);
            if (rowsErr) throw rowsErr;
            if (!rows || rows.length === 0) break;
            collected.push(...(rows as MatchLogRow[]));
            if (rows.length < PAGE_SIZE) break;
          }
          return collected;
        })(),
      ]);

      if (todayRes.error) throw todayRes.error;
      if (regRes.error) throw regRes.error;

      const validLogs = (todayRes.data || []) as MatchLogRow[];
      const tableData = validLogs.map((l) => ({
        ts: l.ts,
        time: formatBangkokTime(l.ts),
        empno: l.player_id || '-',
        name: l.player_name || '-',
        skill: mapDisplaySkill(l.skill),
        action: l.action || '-',
        court: l.court || '-',
        duration: Number(l.duration ?? 0),
      }));

      const todayEndLogs = validLogs.filter((l) => isEndAction(l.action));
      const todayEndCount = todayEndLogs.length;
      const todayStartCount = countUniqueMatches(validLogs);
      const todayLoggedMinutes = todayEndLogs.reduce((acc, l) => {
        const d = Number(l.duration ?? 0);
        return acc + (Number.isFinite(d) && d > 0 ? d : 0);
      }, 0);

      // Compute cumulative lifetime stats strictly for the player's own profile page
      let lifetimeEndCount = 0;
      let lifetimeDurationSum = 0;
      let lifetimeDurationCount = 0;
      const lifetimeStartKeys = new Set<string>();
      const lifetimeDays = new Set<string>();

      for (const l of allPlayerLogs) {
        const isEnd = isEndAction(l.action);
        const isStart = isStartAction(l.action);
        const dur = Number(l.duration ?? 0);

        if (isEnd || isStart) {
          const day = getBangkokDateStr(new Date(l.ts));
          if (day && day !== '1970-01-01') lifetimeDays.add(day);
        }
        if (isEnd) {
          lifetimeEndCount++;
          if (Number.isFinite(dur) && dur > 0) {
            lifetimeDurationSum += dur;
            lifetimeDurationCount++;
          }
        } else if (isStart) {
          const mKey = l.match_group
            ? String(l.match_group)
            : `${l.court || ''}_${formatBangkokMinuteKey(l.ts)}`;
          lifetimeStartKeys.add(mKey);
        }
      }

      const regTotalVisits = Math.max(0, Number(regRes.data?.total_visits ?? 0) || 0);
      const lifetimeTotalMatches = Math.max(
        lifetimeEndCount,
        lifetimeStartKeys.size,
        regTotalVisits
      );
      const avgMinutesPerMatch =
        lifetimeDurationCount > 0 ? Math.round(lifetimeDurationSum / lifetimeDurationCount) : 0;

      return NextResponse.json({
        totalMatches: todayEndCount,
        startedToday: todayStartCount,
        totalPlayers: validLogs.length > 0 ? 1 : 0,
        todayStats: {
          matchesPlayed: todayEndCount,
          totalMinutes: Math.round(todayLoggedMinutes),
        },
        lifetimeStats: {
          totalMatches: lifetimeTotalMatches,
          totalMinutes: Math.round(lifetimeDurationSum),
          totalDays: lifetimeDays.size,
          totalVisits: regTotalVisits,
          avgMinutesPerMatch,
        },
        tableData,
      });
    }

    // Full club report requires Admin session and paginates past PostgREST 1,000-row cap
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const allLogs: MatchLogRow[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, error } = await s
        .from('match_logs')
        .select('ts, action, court, player_id, player_name, skill, match_group, duration')
        .gte('ts', startIso)
        .lte('ts', endIso)
        .order('ts', { ascending: true })
        .range(from, to);

      if (error) throw error;
      if (!data || data.length === 0) break;

      allLogs.push(...(data as MatchLogRow[]));
      if (data.length < PAGE_SIZE) break;
    }

    // Gather distinct player IDs from logs so we can enrich with player_registry (type + latest_skill)
    const distinctIds = Array.from(
      new Set(
        allLogs
          .map((l) => String(l.player_id ?? '').trim())
          .filter(Boolean)
      )
    );

    const regMap = new Map<string, RegistryLite>();
    for (let i = 0; i < distinctIds.length; i += REGISTRY_CHUNK_SIZE) {
      const chunk = distinctIds.slice(i, i + REGISTRY_CHUNK_SIZE);
      const { data: regRows, error: regErr } = await s
        .from('player_registry')
        .select('id, name, latest_skill, type')
        .in('id', chunk);

      if (regErr) throw regErr;
      for (const row of (regRows || []) as RegistryLite[]) {
        if (row.id) regMap.set(String(row.id), row);
      }
    }

    let endDurationSum = 0;
    let endDurationCount = 0;

    type PlayerAccum = {
      id: string;
      name: string;
      latestLogSkill: number | null;
      firstTs: string;
      endCount: number;
      startMatchKeys: Set<string>;
      totalMinutes: number;
    };

    const playerAccumMap = new Map<string, PlayerAccum>();

    const tableData = allLogs.map((l) => {
      const pid = String(l.player_id ?? '').trim();
      const reg = pid ? regMap.get(pid) : undefined;
      const displayLv = mapDisplaySkill(l.skill ?? reg?.latest_skill);
      const dur = Number(l.duration ?? 0);
      const isEnd = isEndAction(l.action);
      const isStart = isStartAction(l.action);

      if (isEnd && Number.isFinite(dur) && dur > 0) {
        endDurationSum += dur;
        endDurationCount++;
      }

      if (pid) {
        let acc = playerAccumMap.get(pid);
        if (!acc) {
          acc = {
            id: pid,
            name: String(l.player_name || reg?.name || '-').trim() || '-',
            latestLogSkill: null,
            firstTs: l.ts,
            endCount: 0,
            startMatchKeys: new Set<string>(),
            totalMinutes: 0,
          };
          playerAccumMap.set(pid, acc);
        } else if (l.player_name && String(l.player_name).trim()) {
          acc.name = String(l.player_name).trim();
        }

        if (l.skill !== null && l.skill !== undefined) {
          const numSkill = Number(l.skill);
          if (Number.isFinite(numSkill) && numSkill > 0) {
            acc.latestLogSkill = numSkill;
          }
        }
        if (isEnd) {
          acc.endCount++;
          if (Number.isFinite(dur) && dur > 0) {
            acc.totalMinutes += dur;
          }
        } else if (isStart) {
          const mKey = l.match_group
            ? String(l.match_group)
            : `${l.court || ''}_${formatBangkokMinuteKey(l.ts)}`;
          acc.startMatchKeys.add(mKey);
        }
      }

      return {
        ts: l.ts,
        time: formatBangkokTime(l.ts),
        empno: pid || '-',
        name: l.player_name || l.match_group || '-',
        skill: displayLv,
        action: l.action || '-',
        court: l.court || '-',
        duration: Number.isFinite(dur) ? dur : 0,
      };
    });

    // Single BOM UTF-8 CSV for match logs
    const csvLines = ['\uFEFFTime,EmpNo,Name,Lv,Action,Court,Duration'];
    for (const r of tableData) {
      csvLines.push(
        [
          csvEscape(r.time),
          csvEscape(r.empno),
          csvEscape(r.name),
          csvEscape(r.skill ?? ''),
          csvEscape(r.action),
          csvEscape(r.court),
          csvEscape(r.duration || ''),
        ].join(',')
      );
    }

    const registeredPlayers: RegisteredPlayerReportRow[] = Array.from(playerAccumMap.values())
      .sort((a, b) => a.firstTs.localeCompare(b.firstTs) || a.id.localeCompare(b.id))
      .map((acc) => {
        const reg = regMap.get(acc.id);
        const mappedSkill = mapDisplaySkill(reg?.latest_skill ?? acc.latestLogSkill);
        const finalName = String(reg?.name || acc.name || '-').trim() || '-';
        return {
          id: acc.id,
          name: finalName,
          skill: mappedSkill,
          type: resolvePlayerType(acc.id, reg?.type),
          firstTime: formatBangkokTime(acc.firstTs),
          matchesPlayed: acc.endCount > 0 ? acc.endCount : acc.startMatchKeys.size,
          totalMinutes: Math.round(acc.totalMinutes),
        };
      });

    // Single BOM UTF-8 CSV for daily registered players
    const regCsvLines = ['\uFEFFEmployee ID,Name,Lv,Type,First Check-in,Matches,Minutes'];
    for (const p of registeredPlayers) {
      regCsvLines.push(
        [
          csvEscape(p.id),
          csvEscape(p.name),
          csvEscape(p.skill ?? ''),
          csvEscape(p.type),
          csvEscape(p.firstTime),
          csvEscape(p.matchesPlayed),
          csvEscape(p.totalMinutes),
        ].join(',')
      );
    }

    const totalMatches = countUniqueMatches(allLogs);
    const avgDuration =
      endDurationCount > 0 ? Math.round(endDurationSum / endDurationCount) : 0;
    const uniquePlayers = new Set(
      allLogs
        .map((l) => String(l.player_id || l.player_name || '').trim())
        .filter(Boolean)
    );

    return NextResponse.json({
      totalMatches,
      totalPlayers: uniquePlayers.size,
      avgDuration,
      tableData,
      csv: `${csvLines.join('\n')}\n`,
      registeredPlayers,
      registeredCsv: `${regCsvLines.join('\n')}\n`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
