import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { getBangkokDayRange, isValidDateStr } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function sanitizeQueryInput(raw: string): string {
  // Strip PostgREST control characters and excessive length
  return raw.replace(/[,()."'`\\]/g, '').trim().slice(0, 80);
}

function escapeLikePattern(value: string): string {
  return value.replace(/[%_]/g, (ch) => `\\${ch}`);
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawQuery = searchParams.get('q');
    const dateParam = searchParams.get('date');

    const s = requireSupabaseAdmin();

    // When no ?q is given, return recent registered players for Admin daily export
    if (!rawQuery || !rawQuery.trim()) {
      const isAdmin = await isAdminRequest(req);
      if (!isAdmin) {
        return NextResponse.json(
          { found: false, error: 'UNAUTHORIZED', message: 'ต้องเข้าสู่ระบบแอดมินก่อน' },
          { status: 401 }
        );
      }

      let listQuery = s
        .from('player_registry')
        .select('id, name, latest_skill, last_seen, total_visits, type')
        .order('last_seen', { ascending: false })
        .limit(500);

      if (isValidDateStr(dateParam)) {
        const { startIso, endIso } = getBangkokDayRange(dateParam);
        listQuery = listQuery.gte('last_seen', startIso).lte('last_seen', endIso);
      }

      const { data, error } = await listQuery;
      if (error) {
        return NextResponse.json({ found: false, error: error.message }, { status: 500 });
      }

      const rows = data || [];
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
        .limit(1),
      s
        .from('player_registry')
        .select('id, name, latest_skill, last_seen, total_visits, type')
        .ilike('name', `%${escapedLike}%`)
        .order('last_seen', { ascending: false })
        .limit(1),
    ]);

    if (exactRes.error) throw exactRes.error;
    if (nameRes.error) throw nameRes.error;

    const match = exactRes.data?.[0] || nameRes.data?.[0];
    if (match) {
      return NextResponse.json({
        found: true,
        id: match.id,
        name: match.name,
        skill: Number(match.latest_skill ?? 2),
        lastSeen: match.last_seen,
        totalVisits: Number(match.total_visits ?? 0),
        type: match.type || 'Emp',
      });
    }

    return NextResponse.json({ found: false });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lookup failed';
    return NextResponse.json({ found: false, error: message }, { status: 500 });
  }
}
