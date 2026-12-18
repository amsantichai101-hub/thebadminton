import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { getBangkokDayRange, getSessionWindowBounds } from '@/lib/time';
import type { ScheduledCourt } from '@/lib/types';
import {
  sendCheckoutReminderNotifications,
  sendSessionEndNotifications,
  type MatchPlayerSummary,
  type PushSendSummary,
} from '@/lib/webpush';

const DEFAULT_TICK_THROTTLE_MS = 15_000;
const CHECKOUT_REMINDER_INTERVAL_MS = 30 * 60 * 1000;

let lastTickAtMs = 0;
let tickInFlight: Promise<SessionTickResult> | null = null;

export type SessionTickResult = {
  ran: boolean;
  stagedNormalized: number;
  autoFinishedCourts: string[];
  autoAddedCourts: string[];
  reminderSent: boolean;
  reminderSummary?: PushSendSummary;
};

export function parseScheduledCourts(raw?: string | null): ScheduledCourt[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: ScheduledCourt[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = String(rec.id || '').trim();
      const courtName = String(rec.courtName || '').trim();
      const activateAt = String(rec.activateAt || '').trim();
      const activateIso = String(rec.activateIso || '').trim();
      const createdAt = String(rec.createdAt || new Date().toISOString()).trim();
      if (!id || !courtName || !activateAt || !activateIso) continue;
      if (Number.isNaN(new Date(activateIso).getTime())) continue;
      out.push({ id, courtName, activateAt, activateIso, createdAt });
    }
    return out.sort((a, b) => a.activateIso.localeCompare(b.activateIso));
  } catch {
    return [];
  }
}

export function parseManualStartedCourts(raw?: string | null): Record<string, string> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [court, val] of Object.entries(parsed as Record<string, unknown>)) {
      const k = String(court || '').trim();
      const v = String(val || '').trim();
      if (k && v) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export async function markCourtManualStarted(court: string, sessionDate: string): Promise<void> {
  const s = requireSupabaseAdmin();
  const { data } = await s
    .from('system_config')
    .select('value')
    .eq('key', 'ManualStartedCourts')
    .maybeSingle();

  const map = parseManualStartedCourts(data?.value);
  map[court] = sessionDate;

  // Prune entries from older dates
  for (const [k, d] of Object.entries(map)) {
    if (d !== sessionDate) delete map[k];
  }

  await s
    .from('system_config')
    .upsert({ key: 'ManualStartedCourts', value: JSON.stringify(map) }, { onConflict: 'key' });
}

export async function clearCourtManualStarted(court: string): Promise<void> {
  const s = requireSupabaseAdmin();
  const { data } = await s
    .from('system_config')
    .select('value')
    .eq('key', 'ManualStartedCourts')
    .maybeSingle();

  const map = parseManualStartedCourts(data?.value);
  if (!(court in map)) return;
  delete map[court];

  await s
    .from('system_config')
    .upsert({ key: 'ManualStartedCourts', value: JSON.stringify(map) }, { onConflict: 'key' });
}

async function claimReminderSlotAtomically(
  prevValue: string | undefined,
  nextIso: string
): Promise<boolean> {
  const s = requireSupabaseAdmin();

  if (prevValue === undefined) {
    // Key does not exist yet: insert so only one instance wins
    const { error } = await s
      .from('system_config')
      .insert({ key: 'CheckoutReminderLastSentAt', value: nextIso });
    return !error;
  }

  // Optimistic CAS update: only wins if value is still `prevValue`
  const { data, error } = await s
    .from('system_config')
    .update({ value: nextIso })
    .eq('key', 'CheckoutReminderLastSentAt')
    .eq('value', prevValue)
    .select('key');

  if (error) return false;
  return Array.isArray(data) && data.length > 0;
}

async function finishCourtWithoutAutoMatch(court: string): Promise<{
  ok: boolean;
  players: MatchPlayerSummary[];
}> {
  const s = requireSupabaseAdmin();
  const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_finish_match', {
    p_court: court,
  });

  if (!rpcErr && rpcRaw && (rpcRaw as { ok?: boolean }).ok) {
    const finished = ((rpcRaw as { finished_players?: Array<{ id?: string; name?: string }> })
      .finished_players || [])
      .filter((p) => Boolean(p?.id))
      .map((p) => ({ id: String(p.id), name: String(p.name || p.id) }));
    return { ok: true, players: finished };
  }

  // Safe direct fallback if rpc_finish_match fails unexpectedly
  const { data: deletedRows, error: delErr } = await s
    .from('active_courts')
    .delete()
    .eq('court', court)
    .select('*');

  if (delErr || !deletedRows || deletedRows.length === 0) {
    return { ok: false, players: [] };
  }

  const row = deletedRows[0] as Record<string, unknown>;
  await s.from('active_court_players').delete().eq('court', court);

  const startMs = new Date(String(row.start_time || new Date().toISOString())).getTime();
  const duration = Math.max(1, Math.floor(Math.max(0, Date.now() - startMs) / 60000));
  const players: MatchPlayerSummary[] = [];
  const slots = [
    { id: row.p1_id, name: row.p1_name, skill: row.p1_skill },
    { id: row.p2_id, name: row.p2_name, skill: row.p2_skill },
    { id: row.p3_id, name: row.p3_name, skill: row.p3_skill },
    { id: row.p4_id, name: row.p4_name, skill: row.p4_skill },
  ];

  const nowIso = new Date().toISOString();
  for (let i = 0; i < slots.length; i++) {
    const sl = slots[i];
    const pid = String(sl.id || '').trim();
    if (!pid) continue;
    const pname = String(sl.name || pid);
    const pskill = Number(sl.skill ?? 2);
    players.push({ id: pid, name: pname });

    await s.from('match_logs').insert({
      ts: nowIso,
      action: 'End Match',
      court,
      player_id: pid,
      player_name: pname,
      skill: pskill,
      duration,
      details: 'Auto-finished at PlayEndTime',
    });

    await s.from('player_queue').upsert(
      {
        id: pid,
        name: pname,
        skill: pskill,
        ts: new Date(Date.now() + i).toISOString(),
        type: pid.startsWith('9') && pid.length >= 8 ? 'Guest' : 'Emp',
        play_count: 1,
        is_paused: false,
      },
      { onConflict: 'id' }
    );
  }

  return { ok: true, players };
}

/**
 * Runs idempotent session-level automation:
 * 1) Staged start time: courts placed before PlayStartTime wait at PlayStartTime (unless manual-started).
 * 2) Auto-finish all active matches once PlayEndTime is reached (without triggering AutoMatch).
 * 3) Periodic 30-minute checkout reminder when enabled by Admin (atomic CAS anti-duplicate).
 */
export async function runSessionAutomationTick(options?: {
  bypassThrottle?: boolean;
  forceReminder?: boolean;
}): Promise<SessionTickResult> {
  const bypass = Boolean(options?.bypassThrottle || options?.forceReminder);
  const nowMs = Date.now();

  if (!bypass && nowMs - lastTickAtMs < DEFAULT_TICK_THROTTLE_MS) {
    return {
      ran: false,
      stagedNormalized: 0,
      autoFinishedCourts: [],
      autoAddedCourts: [],
      reminderSent: false,
    };
  }

  if (tickInFlight && !options?.forceReminder) {
    return tickInFlight;
  }

  const run = (async (): Promise<SessionTickResult> => {
    lastTickAtMs = Date.now();
    const s = requireSupabaseAdmin();
    const now = new Date();
    const { startIso: todayStartIso } = getBangkokDayRange();

    const [configRes, courtsRes, queueRes] = await Promise.all([
      s
        .from('system_config')
        .select('key, value')
        .in('key', [
          'Courts',
          'ScheduledCourts',
          'AutoMatch',
          'PlayStartTime',
          'PlayEndTime',
          'AutoSessionSchedule',
          'ManualStartedCourts',
          'CheckoutReminderEnabled',
          'CheckoutReminderLastSentAt',
          'EnableNotify',
          'EnforcePlayTime',
        ]),
      s.from('active_courts').select('court, start_time, p1_id, p1_name, p2_id, p2_name, p3_id, p3_name, p4_id, p4_name'),
      s.from('player_queue').select('id, name, ts, is_paused'),
    ]);

    if (configRes.error || courtsRes.error || queueRes.error) {
      return {
        ran: false,
        stagedNormalized: 0,
        autoFinishedCourts: [],
        autoAddedCourts: [],
        reminderSent: false,
      };
    }

    const cfg = new Map<string, string>();
    for (const row of configRes.data || []) {
      cfg.set(String(row.key), String(row.value ?? ''));
    }

    const playStartTime = cfg.get('PlayStartTime') || '20:00';
    const playEndTime = cfg.get('PlayEndTime') || '22:30';
    const autoSessionSchedule = cfg.get('AutoSessionSchedule') !== 'false';
    const enableNotify = cfg.get('EnableNotify') !== 'false';
    const enforcePlayTime = cfg.get('EnforcePlayTime') === 'true';
    const checkoutReminderEnabled = cfg.get('CheckoutReminderEnabled') === 'true';
    const manualStarted = parseManualStartedCourts(cfg.get('ManualStartedCourts'));

    const bounds = getSessionWindowBounds(playStartTime, playEndTime, now);
    const activeCourts = courtsRes.data || [];

    let stagedNormalized = 0;
    const autoFinishedCourts: string[] = [];
    const autoAddedCourts: string[] = [];
    let reminderSent = false;
    let reminderSummary: PushSendSummary | undefined;

    // 0) Scheduled Courts: auto-add any scheduled court whose activation time has arrived
    const scheduledCourts = parseScheduledCourts(cfg.get('ScheduledCourts'));
    if (scheduledCourts.length > 0) {
      const dueCourts = scheduledCourts.filter(
        (sc) => new Date(sc.activateIso).getTime() <= now.getTime()
      );
      if (dueCourts.length > 0) {
        const remainingScheduled = scheduledCourts.filter(
          (sc) => new Date(sc.activateIso).getTime() > now.getTime()
        );
        const existingCourts = (cfg.get('Courts') || 'Court 1, Court 2')
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
        const existingLower = new Set(existingCourts.map((c) => c.toLowerCase()));
        const nextCourts = [...existingCourts];

        for (const sc of dueCourts) {
          if (!existingLower.has(sc.courtName.toLowerCase())) {
            nextCourts.push(sc.courtName);
            existingLower.add(sc.courtName.toLowerCase());
            autoAddedCourts.push(sc.courtName);
          }
        }

        const upserts: Array<{ key: string; value: string }> = [
          { key: 'ScheduledCourts', value: JSON.stringify(remainingScheduled) },
        ];
        if (autoAddedCourts.length > 0) {
          upserts.push({ key: 'Courts', value: nextCourts.join(', ') });
        }

        const { error: schedUpdErr } = await s
          .from('system_config')
          .upsert(upserts, { onConflict: 'key' });

        if (!schedUpdErr && autoAddedCourts.length > 0 && cfg.get('AutoMatch') === 'true') {
          try {
            const { runServerAutoMatch } = await import('@/lib/autoMatch');
            await runServerAutoMatch();
          } catch (autoErr) {
            console.error('[sessionScheduler] AutoMatch after scheduled court add failed:', autoErr);
          }
        }
      }
    }

    // 1) Before PlayStartTime: ensure non-manually-started matches placed today wait at PlayStartTime
    if (autoSessionSchedule && bounds.valid && bounds.isBeforeStart && activeCourts.length > 0) {
      const todayStartMs = new Date(todayStartIso).getTime();
      const targetStartMs = bounds.sessionStart.getTime();

      for (const row of activeCourts) {
        const court = String(row.court || '').trim();
        if (!court) continue;
        if (manualStarted[court] === bounds.sessionDate) continue;

        const rowStartMs = new Date(String(row.start_time || 0)).getTime();
        // If placed today before PlayStartTime (and not already aligned to PlayStartTime), align to PlayStartTime
        if (Number.isFinite(rowStartMs) && rowStartMs >= todayStartMs && rowStartMs < targetStartMs) {
          const { error: updErr } = await s
            .from('active_courts')
            .update({ start_time: bounds.sessionStartIso })
            .eq('court', court);
          if (!updErr) stagedNormalized++;
        }
      }
    }

    // 2) After PlayEndTime: auto-finish all active matches started before PlayEndTime
    if (autoSessionSchedule && bounds.valid && bounds.isAfterEnd && activeCourts.length > 0) {
      const sessionEndMs = bounds.sessionEnd.getTime();
      const courtsToEnd = activeCourts.filter((row) => {
        const startMs = new Date(String(row.start_time || 0)).getTime();
        return Number.isFinite(startMs) && startMs < sessionEndMs;
      });

      if (courtsToEnd.length > 0) {
        const allEndedPlayers: MatchPlayerSummary[] = [];
        for (const row of courtsToEnd) {
          const court = String(row.court || '').trim();
          if (!court) continue;
          try {
            const res = await finishCourtWithoutAutoMatch(court);
            if (res.ok) {
              autoFinishedCourts.push(court);
              allEndedPlayers.push(...res.players);
            }
          } catch (err) {
            console.error(`[sessionScheduler] Failed auto-finishing court ${court}:`, err);
          }
        }

        if (autoFinishedCourts.length > 0) {
          await s
            .from('system_config')
            .upsert(
              { key: 'LastAutoEndAt', value: now.toISOString() },
              { onConflict: 'key' }
            );

          if (enableNotify && allEndedPlayers.length > 0) {
            try {
              await sendSessionEndNotifications(allEndedPlayers, playEndTime, bounds.sessionDate);
            } catch (pushErr) {
              console.error('[sessionScheduler] Session end push failed:', pushErr);
            }
          }
        }
      }
    }

    // 3) Periodic 30-minute checkout reminder (Admin toggleable)
    const waitingPlayers: MatchPlayerSummary[] = (queueRes.data || [])
      .filter((r) => Boolean(r.id))
      .map((r) => ({ id: String(r.id), name: String(r.name || r.id) }));

    const shouldConsiderReminder =
      waitingPlayers.length > 0 &&
      (options?.forceReminder ||
        (checkoutReminderEnabled &&
          enableNotify &&
          (!enforcePlayTime || bounds.isWithinSession)));

    if (shouldConsiderReminder) {
      const rawLast = cfg.has('CheckoutReminderLastSentAt')
        ? cfg.get('CheckoutReminderLastSentAt')
        : undefined;
      const lastSentMs = rawLast ? new Date(rawLast).getTime() : 0;
      const hasValidLast = Number.isFinite(lastSentMs) && lastSentMs > 0;

      let isDue = Boolean(options?.forceReminder);
      if (!isDue) {
        if (hasValidLast) {
          isDue = now.getTime() - lastSentMs >= CHECKOUT_REMINDER_INTERVAL_MS;
        } else if (bounds.valid && bounds.isWithinSession) {
          // First reminder of the session fires 30 minutes after PlayStartTime
          isDue = now.getTime() - bounds.sessionStart.getTime() >= CHECKOUT_REMINDER_INTERVAL_MS;
        } else {
          // Seed timestamp so the first reminder fires 30 minutes later rather than never
          await claimReminderSlotAtomically(rawLast, now.toISOString());
          isDue = false;
        }
      }

      if (isDue) {
        const nextIso = now.toISOString();
        let wonSlot = false;
        if (options?.forceReminder) {
          const { error: upErr } = await s
            .from('system_config')
            .upsert({ key: 'CheckoutReminderLastSentAt', value: nextIso }, { onConflict: 'key' });
          wonSlot = !upErr;
        } else {
          wonSlot = await claimReminderSlotAtomically(rawLast, nextIso);
        }

        if (wonSlot) {
          reminderSent = true;
          const slotKey = String(Math.floor(now.getTime() / (15 * 60 * 1000)));
          try {
            reminderSummary = await sendCheckoutReminderNotifications(waitingPlayers, slotKey);
          } catch (pushErr) {
            console.error('[sessionScheduler] Checkout reminder push failed:', pushErr);
          }
        }
      }
    }

    return {
      ran: true,
      stagedNormalized,
      autoFinishedCourts,
      autoAddedCourts,
      reminderSent,
      reminderSummary,
    };
  })();

  if (!options?.forceReminder) {
    tickInFlight = run;
  }

  try {
    return await run;
  } finally {
    if (tickInFlight === run) {
      tickInFlight = null;
    }
  }
}
