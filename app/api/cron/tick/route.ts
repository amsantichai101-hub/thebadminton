import { NextResponse } from 'next/server';
import { runSessionAutomationTick } from '@/lib/sessionScheduler';
import { invalidateStateCache } from '@/lib/stateCache';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function handleTick(req: Request) {
  try {
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    if (cronSecret) {
      const authHeader = req.headers.get('authorization') || '';
      if (authHeader && authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 });
      }
    }

    const result = await runSessionAutomationTick({ bypassThrottle: true });
    if (
      result.stagedNormalized > 0 ||
      result.autoFinishedCourts.length > 0 ||
      result.autoAddedCourts.length > 0 ||
      result.reminderSent
    ) {
      invalidateStateCache();
    }

    return NextResponse.json({
      ok: true,
      ...result,
      serverTime: new Date().toISOString(),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Tick failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return handleTick(req);
}

export async function POST(req: Request) {
  return handleTick(req);
}
