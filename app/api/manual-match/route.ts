import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { startMatchSafely } from '@/lib/matchStart';
import { invalidateStateCache, resolveNextWarmupPlayers } from '@/lib/stateCache';
import { sendMatchStartNotifications } from '@/lib/webpush';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body?.ids) ? body.ids : [];
    const orderedUniqueIds: string[] = [];
    for (const raw of rawIds) {
      const id = String(raw || '').trim();
      if (id && !orderedUniqueIds.includes(id)) {
        orderedUniqueIds.push(id);
      }
    }

    if (orderedUniqueIds.length !== 4) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'INVALID_PLAYERS',
          message: 'กรุณาเลือกผู้เล่น 4 คนที่ไม่ซ้ำกัน',
        },
        { status: 400 }
      );
    }

    const court = body?.court != null ? String(body.court).trim() : '';
    const manualPreviewId =
      body?.manualPreviewId != null && String(body.manualPreviewId).trim() !== ''
        ? String(body.manualPreviewId).trim()
        : null;
    const manualCourtName =
      body?.manualCourtName != null && String(body.manualCourtName).trim()
        ? String(body.manualCourtName).trim()
        : null;

    const result = await startMatchSafely({
      playerIds: orderedUniqueIds,
      requestedCourt: court || null,
      manualPreviewId,
      manualCourtName,
    });

    if (!result.ok) {
      const badRequestErrors = new Set(['INVALID_PLAYERS', 'DUPLICATE_PLAYERS']);
      const statusCode = result.error && badRequestErrors.has(result.error) ? 400 : 409;
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: result.error || 'START_MATCH_FAILED',
          message: result.message || 'ไม่สามารถจัดลงสนามได้',
        },
        { status: statusCode }
      );
    }

    invalidateStateCache();

    const startedPlayers = (result.players || []).map((p) => ({
      id: String(p.id),
      name: String(p.name),
    }));
    const nextWaiting = await resolveNextWarmupPlayers(result.nextWaiting || []);
    const assignedCourt = String(result.court || court);

    try {
      await sendMatchStartNotifications(
        [{ court: assignedCourt, players: startedPlayers }],
        nextWaiting
      );
    } catch (pushErr) {
      console.error('[/api/manual-match] Web Push error:', pushErr);
    }

    return NextResponse.json({
      status: 'success',
      ok: true,
      court: assignedCourt,
      matchGroup: result.matchGroup,
      players: result.players || [],
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Manual match failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
