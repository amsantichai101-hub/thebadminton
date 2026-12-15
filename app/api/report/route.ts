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

function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function countUniqueMatches(logs: MatchLogRow[]): number {
  const keys = new Set<string>();
  for (const l of logs) {
    const action = String(l.action || '');
    if (action.toLowerCase().includes('start') || action.includes('ลงสนาม')) {
      const key = l.match_group
        ? String(l.match_group)
        : `${l.court || ''}_${formatBangkokMinuteKey(l.ts)}`;
      keys.add(key);
    }
  }
  return keys.size;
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

    // Fast public path for an individual player's Profile history (no CSV, direct indexed filter)
    if (playerId) {
      const { data, error } = await s
        .from('match_logs')
        .select('ts, action, court, player_id, player_name, duration, match_group')
        .eq('player_id', playerId)
        .gte('ts', startIso)
        .lte('ts', endIso)
        .order('ts', { ascending: true })
        .limit(500);

      if (error) throw error;

      const validLogs = (data || []) as MatchLogRow[];
      const tableData = validLogs.map((l) => ({
        ts: l.ts,
        time: formatBangkokTime(l.ts),
        empno: l.player_id || '-',
        name: l.player_name || '-',
        action: l.action || '-',
        court: l.court || '-',
        duration: Number(l.duration ?? 0),
      }));

      const endMatchCount = validLogs.filter((l) =>
        String(l.action || '').toLowerCase().includes('end')
      ).length;
      const startMatchCount = countUniqueMatches(validLogs);

      return NextResponse.json({
        totalMatches: endMatchCount > 0 ? endMatchCount : startMatchCount,
        totalPlayers: validLogs.length > 0 ? 1 : 0,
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

    const tableData = allLogs.map((l) => ({
      ts: l.ts,
      time: formatBangkokTime(l.ts),
      empno: l.player_id || '-',
      name: l.player_name || l.match_group || '-',
      action: l.action || '-',
      court: l.court || '-',
      duration: Number(l.duration ?? 0),
    }));

    const csvLines = ['\uFEFFTime,EmpNo,Name,Action,Court,Duration'];
    for (const r of tableData) {
      csvLines.push(
        [
          csvEscape(r.time),
          csvEscape(r.empno),
          csvEscape(r.name),
          csvEscape(r.action),
          csvEscape(r.court),
          csvEscape(r.duration || ''),
        ].join(',')
      );
    }

    const totalMatches = countUniqueMatches(allLogs);
    const uniquePlayers = new Set(
      allLogs
        .map((l) => String(l.player_id || l.player_name || '').trim())
        .filter(Boolean)
    );

    return NextResponse.json({
      totalMatches,
      totalPlayers: uniquePlayers.size,
      tableData,
      csv: `${csvLines.join('\n')}\n`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
