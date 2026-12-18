export const BANGKOK_TIMEZONE = 'Asia/Bangkok';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const bangkokDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BANGKOK_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const bangkokTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: BANGKOK_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Returns YYYY-MM-DD in Asia/Bangkok (+07:00) timezone.
 */
export function getBangkokDateStr(date: Date = new Date()): string {
  const parts = bangkokDateFormatter.formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function isValidDateStr(value?: string | null): value is string {
  return typeof value === 'string' && DATE_RE.test(value.trim());
}

/**
 * Returns UTC ISO bounds covering a full calendar day in Asia/Bangkok (+07:00).
 */
export function getBangkokDayRange(dateStr?: string | null): {
  dateStr: string;
  startIso: string;
  endIso: string;
} {
  const normalized = isValidDateStr(dateStr) ? dateStr.trim() : getBangkokDateStr();
  const startIso = new Date(`${normalized}T00:00:00.000+07:00`).toISOString();
  const endIso = new Date(`${normalized}T23:59:59.999+07:00`).toISOString();
  return { dateStr: normalized, startIso, endIso };
}

/**
 * Returns UTC ISO bounds covering [startDate, endDate] inclusive in Asia/Bangkok (+07:00).
 */
export function getBangkokDateRange(
  startDateStr?: string | null,
  endDateStr?: string | null
): {
  startDate: string;
  endDate: string;
  startIso: string;
  endIso: string;
} {
  const today = getBangkokDateStr();
  const s = isValidDateStr(startDateStr) ? startDateStr.trim() : today;
  const e = isValidDateStr(endDateStr) ? endDateStr.trim() : s;
  const [startDate, endDate] = s <= e ? [s, e] : [e, s];

  return {
    startDate,
    endDate,
    startIso: new Date(`${startDate}T00:00:00.000+07:00`).toISOString(),
    endIso: new Date(`${endDate}T23:59:59.999+07:00`).toISOString(),
  };
}

/**
 * Formats an ISO timestamp or Date as HH:mm in Asia/Bangkok timezone.
 */
export function formatBangkokTime(input: string | Date): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '-';
  return bangkokTimeFormatter.format(d);
}

/**
 * Formats an ISO timestamp as YYYY-MM-DD HH:mm in Asia/Bangkok timezone (used for legacy match grouping).
 */
export function formatBangkokMinuteKey(input: string | Date): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${getBangkokDateStr(d)} ${formatBangkokTime(d)}`;
}

function parseHHMM(hhmm: string): number | null {
  const m = HHMM_RE.exec(String(hhmm || '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function isValidHHMM(value: string): boolean {
  return HHMM_RE.test(String(value || '').trim());
}

function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const base = new Date(`${dateStr}T12:00:00.000+07:00`);
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return getBangkokDateStr(base);
}

function buildBangkokDate(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm.trim()}:00.000+07:00`);
}

export type SessionWindowBounds = {
  valid: boolean;
  sessionDate: string;
  sessionStart: Date;
  sessionEnd: Date;
  sessionStartIso: string;
  sessionEndIso: string;
  isBeforeStart: boolean;
  isWithinSession: boolean;
  isAfterEnd: boolean;
};

/**
 * Computes exact UTC timestamps for the current Bangkok session window [startHHMM, endHHMM].
 * Supports both normal same-day windows (e.g. 20:00 - 22:00) and overnight windows (e.g. 21:00 - 01:30).
 */
export function getSessionWindowBounds(
  startHHMM: string,
  endHHMM: string,
  now: Date = new Date()
): SessionWindowBounds {
  const startMin = parseHHMM(startHHMM);
  const endMin = parseHHMM(endHHMM);
  const todayStr = getBangkokDateStr(now);

  if (startMin === null || endMin === null || startMin === endMin) {
    const fallbackStart = new Date(`${todayStr}T00:00:00.000+07:00`);
    const fallbackEnd = new Date(`${todayStr}T23:59:59.999+07:00`);
    return {
      valid: false,
      sessionDate: todayStr,
      sessionStart: fallbackStart,
      sessionEnd: fallbackEnd,
      sessionStartIso: fallbackStart.toISOString(),
      sessionEndIso: fallbackEnd.toISOString(),
      isBeforeStart: false,
      isWithinSession: true,
      isAfterEnd: false,
    };
  }

  const parts = bangkokTimeFormatter.formatToParts(now);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const curMin = hour * 60 + minute;

  let sessionStart: Date;
  let sessionEnd: Date;
  let sessionDate = todayStr;

  if (startMin < endMin) {
    // Same-day window, e.g. 20:00 -> 22:00
    sessionStart = buildBangkokDate(todayStr, startHHMM);
    sessionEnd = buildBangkokDate(todayStr, endHHMM);
  } else {
    // Overnight window, e.g. 21:00 -> 01:30
    // If current time is still within 4 hours after overnight end (or before end), anchor to yesterday's start
    const postEndGraceMin = Math.min(startMin - 60, endMin + 240);
    if (curMin <= postEndGraceMin) {
      sessionDate = addDaysToDateStr(todayStr, -1);
      sessionStart = buildBangkokDate(sessionDate, startHHMM);
      sessionEnd = buildBangkokDate(todayStr, endHHMM);
    } else {
      sessionDate = todayStr;
      sessionStart = buildBangkokDate(todayStr, startHHMM);
      sessionEnd = buildBangkokDate(addDaysToDateStr(todayStr, 1), endHHMM);
    }
  }

  const nowMs = now.getTime();
  const startMs = sessionStart.getTime();
  const endMs = sessionEnd.getTime();

  return {
    valid: true,
    sessionDate,
    sessionStart,
    sessionEnd,
    sessionStartIso: sessionStart.toISOString(),
    sessionEndIso: sessionEnd.toISOString(),
    isBeforeStart: nowMs < startMs,
    isWithinSession: nowMs >= startMs && nowMs < endMs,
    isAfterEnd: nowMs >= endMs,
  };
}

/**
 * Checks whether `now` falls within [startHHMM, endHHMM] in Asia/Bangkok timezone.
 * Supports overnight windows (e.g. 22:00 - 02:00).
 */
export function isWithinPlayWindow(
  startHHMM: string,
  endHHMM: string,
  now: Date = new Date()
): boolean {
  const startMin = parseHHMM(startHHMM);
  const endMin = parseHHMM(endHHMM);
  if (startMin === null || endMin === null) return true;

  const parts = bangkokTimeFormatter.formatToParts(now);

  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const curMin = hour * 60 + minute;

  if (startMin <= endMin) {
    return curMin >= startMin && curMin <= endMin;
  }
  // Overnight wrap-around (e.g. 21:00 -> 01:30)
  return curMin >= startMin || curMin <= endMin;
}

/**
 * Resolves a Bangkok HH:MM target time for scheduling a court addition.
 * Supports overnight scheduling (e.g. scheduling 00:30 while it is currently 22:30).
 */
export function resolveScheduledActivateIso(
  hhmm: string,
  now: Date = new Date()
): { valid: boolean; isPast: boolean; activateAt: string; activateIso: string } {
  const trimmed = String(hhmm || '').trim();
  const targetMin = parseHHMM(trimmed);
  if (targetMin === null) {
    return { valid: false, isPast: true, activateAt: trimmed, activateIso: '' };
  }

  const todayStr = getBangkokDateStr(now);
  const parts = bangkokTimeFormatter.formatToParts(now);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const curMin = hour * 60 + minute;

  let targetDate = buildBangkokDate(todayStr, trimmed);
  if (targetDate.getTime() <= now.getTime()) {
    // Allow evening -> post-midnight overnight scheduling (e.g. 20:00 scheduling 00:30)
    if (curMin >= 18 * 60 && targetMin <= 5 * 60) {
      targetDate = buildBangkokDate(addDaysToDateStr(todayStr, 1), trimmed);
    } else {
      return {
        valid: true,
        isPast: true,
        activateAt: trimmed,
        activateIso: targetDate.toISOString(),
      };
    }
  }

  return {
    valid: true,
    isPast: false,
    activateAt: trimmed,
    activateIso: targetDate.toISOString(),
  };
}
