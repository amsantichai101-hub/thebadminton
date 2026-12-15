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
