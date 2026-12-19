import type { PreviewMatch, ScheduledCourt } from '@/lib/types';

export type WaitTimeInput = {
  playerId: string;
  activeWaiting: ReadonlyArray<{ id: string }>;
  previewQueue: ReadonlyArray<PreviewMatch>;
  playing: ReadonlyArray<{ court: string; startTime: string }>;
  courtCount: number;
  avgMatchDuration: number;
  scheduledCourts?: ReadonlyArray<Pick<ScheduledCourt, 'activateIso'>>;
  nowMs?: number;
};

/**
 * Estimates how many minutes until a court opens up for `playerId` to START playing.
 * Scales accurately with:
 * - Current match elapsed time vs daily average match duration
 * - Total active/empty courts (plus scheduled courts opening soon)
 * - Actual queue group position (Q #1 -> 0 groups ahead, Q #2 -> 1 group ahead, etc.)
 */
export function estimatePlayerWaitMinutes(input: WaitTimeInput): number | null {
  const {
    playerId,
    activeWaiting,
    previewQueue,
    playing,
    courtCount,
    avgMatchDuration,
    scheduledCourts = [],
    nowMs = Date.now(),
  } = input;

  const pid = String(playerId || '').trim();
  if (!pid) return null;

  const waitIdx = activeWaiting.findIndex((p) => String(p.id) === pid);
  const previewIdx = previewQueue.findIndex((m) =>
    m.teams.flat().some((p) => String(p.id) === pid)
  );

  if (waitIdx === -1 && previewIdx === -1) return null;

  // How many 4-player groups play BEFORE this player's group
  const groupsAhead =
    previewIdx >= 0
      ? previewIdx
      : Math.max(previewQueue.length, Math.floor(Math.max(0, waitIdx) / 4));

  const avgDur = Math.max(5, Math.min(60, Number(avgMatchDuration) || 20));
  const totalCourts = Math.max(1, courtCount || playing.length || 1);

  // Minutes from now until each court is free for the next match
  const timeline: number[] = [];

  for (const c of playing) {
    const startMs = new Date(c.startTime).getTime();
    if (!Number.isFinite(startMs)) {
      timeline.push(avgDur);
      continue;
    }
    if (startMs > nowMs) {
      // Staged before PlayStartTime: court finishes after start wait + 1 full match
      const waitToStartMin = (startMs - nowMs) / 60000;
      timeline.push(waitToStartMin + avgDur);
    } else {
      const elapsedMin = Math.max(0, (nowMs - startMs) / 60000);
      // Active court already near/past avg duration is about to finish (~1 min left, not 0 like an empty court)
      timeline.push(Math.max(1, avgDur - elapsedMin));
    }
  }

  // Empty courts are available immediately (0 min wait)
  while (timeline.length < totalCourts) {
    timeline.push(0);
  }

  // Scheduled extra courts opening in the future add capacity at their activation time
  for (const sc of scheduledCourts) {
    const actMs = new Date(sc.activateIso).getTime();
    if (Number.isFinite(actMs) && actMs > nowMs) {
      timeline.push((actMs - nowMs) / 60000);
    }
  }

  timeline.sort((a, b) => a - b);

  // Simulate each group ahead taking the earliest available court
  for (let i = 0; i < groupsAhead; i++) {
    const nextFree = timeline.shift() ?? 0;
    timeline.push(nextFree + avgDur);
    timeline.sort((a, b) => a - b);
  }

  const myStartWait = timeline[0] ?? 0;
  if (myStartWait <= 0) return 0;
  return Math.max(1, Math.ceil(myStartWait));
}
