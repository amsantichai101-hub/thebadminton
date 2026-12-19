import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { runServerAutoMatch } from '@/lib/autoMatch';
import { normalizeMatchMode, VALID_MATCH_MODES, type MatchMode } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const forceMatches =
      typeof body?.forceMatches === 'number' && body.forceMatches > 0
        ? Math.floor(body.forceMatches)
        : undefined;

    const rawMode =
      typeof body?.mode === 'string' ? body.mode.trim().toLowerCase() : undefined;
    const requestedMode: MatchMode | undefined =
      rawMode && (VALID_MATCH_MODES as readonly string[]).includes(rawMode)
        ? normalizeMatchMode(rawMode)
        : undefined;

    const result = await runServerAutoMatch({
      force: true,
      mode: requestedMode,
      maxMatches: forceMatches,
    });

    if (result.matchesStarted === 0) {
      return NextResponse.json({
        status: 'warning',
        ok: true,
        matchesStarted: 0,
        startedMatches: [],
        reason: result.reason,
        message: result.reasonMessage || 'ไม่มีคอร์ทว่างหรือผู้เล่นในคิวรอไม่ครบ 4 คน',
      });
    }

    return NextResponse.json({
      status: 'success',
      ok: true,
      matchesStarted: result.matchesStarted,
      startedMatches: result.startedMatches,
      message: `ปล่อยคิวลงสนามแล้ว ${result.matchesStarted} คอร์ท`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Auto match failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
