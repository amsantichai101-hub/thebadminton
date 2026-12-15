import { NextRequest, NextResponse } from 'next/server';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { formatBangkokMinuteKey, getBangkokDateRange, getBangkokDateStr } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RpcAnalyticsResult = {
  ok?: boolean;
  totalMatches?: number;
  totalPlayers?: number;
  avgDuration?: number;
  courtUsage?: Array<{ court: string; matches: number; avgDuration: number }>;
  topPlayers?: Array<Record<string, unknown>>;
  recentLogs?: Array<Record<string, unknown>>;
};

type LogRow = {
  id?: number;
  ts: string;
  action?: string | null;
  court?: string | null;
  player_id?: string | null;
  player_name?: string | null;
  skill?: number | null;
  match_group?: string | null;
  duration?: number | null;
  details?: string | null;
};

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('rpc_analytics_summary') ||
    msg.includes('could not find the function')
  );
}

async function computeFallbackAnalytics(startIso: string, endIso: string) {
  const s = requireSupabaseAdmin();
  const pageSize = 1000;
  const maxPages = 10;
  const logs: LogRow[] = [];

  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await s
      .from('match_logs')
      .select('id, ts, action, court, player_id, player_name, skill, match_group, duration, details')
      .gte('ts', startIso)
      .lte('ts', endIso)
      .order('ts', { ascending: false })
      .range(from, to);

    if (error) throw error;
    if (!data || data.length === 0) break;
    logs.push(...(data as LogRow[]));
    if (data.length < pageSize) break;
  }

  const { data: topPlayers, error: topErr } = await s
    .from('player_registry')
    .select('id, name, latest_skill, total_visits, last_seen, type')
    .order('total_visits', { ascending: false })
    .limit(10);

  if (topErr) throw topErr;

  const matchKeys = new Set<string>();
  const playerKeys = new Set<string>();
  let durationSum = 0;
  let durationCount = 0;

  const courtStats = new Map<
    string,
    { matchKeys: Set<string>; durSum: number; durCount: number }
  >();

  for (const l of logs) {
    const action = String(l.action || '');
    const isStart = action.toLowerCase().includes('start') || action.includes('ลงสนาม');
    const pKey = String(l.player_id || l.player_name || '').trim();
    if (pKey) playerKeys.add(pKey);

    const dur = Number(l.duration ?? 0);
    if (Number.isFinite(dur) && dur > 0) {
      durationSum += dur;
      durationCount++;
    }

    const mKey = l.match_group
      ? String(l.match_group)
      : `${l.court || ''}_${formatBangkokMinuteKey(l.ts)}`;
    if (isStart) matchKeys.add(mKey);

    const court = String(l.court || '').trim();
    if (court) {
      let bucket = courtStats.get(court);
      if (!bucket) {
        bucket = { matchKeys: new Set<string>(), durSum: 0, durCount: 0 };
        courtStats.set(court, bucket);
      }
      if (isStart) bucket.matchKeys.add(mKey);
      if (Number.isFinite(dur) && dur > 0) {
        bucket.durSum += dur;
        bucket.durCount++;
      }
    }
  }

  const courtUsage = Array.from(courtStats.entries())
    .map(([court, st]) => ({
      court,
      matches: st.matchKeys.size,
      avgDuration: st.durCount > 0 ? Math.round(st.durSum / st.durCount) : 0,
    }))
    .sort((a, b) => b.matches - a.matches || a.court.localeCompare(b.court));

  const totalPlayers = playerKeys.size;
  return {
    ok: true,
    totalMatches: matchKeys.size,
    totalPlayers,
    uniquePlayers: totalPlayers,
    avgDuration: durationCount > 0 ? Math.round(durationSum / durationCount) : 0,
    courtUsage,
    topPlayers: topPlayers || [],
    recentLogs: logs.slice(0, 50),
  };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const today = getBangkokDateStr();
    const startParam = searchParams.get('startDate') || today;
    const endParam = searchParams.get('endDate') || startParam;

    const { startIso, endIso } = getBangkokDateRange(startParam, endParam);
    const s = requireSupabaseAdmin();

    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_analytics_summary', {
      p_start: startIso,
      p_end: endIso,
    });

    if (!rpcErr && rpcRaw && (rpcRaw as RpcAnalyticsResult).ok) {
      const summary = rpcRaw as RpcAnalyticsResult;
      const totalPlayers = Number(summary.totalPlayers ?? 0);
      return NextResponse.json({
        ok: true,
        totalMatches: Number(summary.totalMatches ?? 0),
        totalPlayers,
        uniquePlayers: totalPlayers,
        avgDuration: Number(summary.avgDuration ?? 0),
        courtUsage: summary.courtUsage ?? [],
        topPlayers: summary.topPlayers ?? [],
        recentLogs: summary.recentLogs ?? [],
      });
    }

    if (rpcErr && !isMissingRpcError(rpcErr)) {
      throw rpcErr;
    }

    const fallback = await computeFallbackAnalytics(startIso, endIso);
    return NextResponse.json(fallback);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load analytics';
    console.error('[/api/analytics] Error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
