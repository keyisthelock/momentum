/**
 * Calendar-date utilities. A "local date" is a 'YYYY-MM-DD' string in the user's IANA
 * time zone. All arithmetic is done on UTC-midnight Date objects so it is immune to the
 * server's own time zone and to daylight-saving transitions.
 */

export type LocalDate = string; // 'YYYY-MM-DD'

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidLocalDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = formatterCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(tz, f);
  }
  return f;
}

/** The local calendar date and wall-clock time for an instant in a time zone. */
export function zonedParts(instant: Date, tz: string): { date: LocalDate; time: string; hour: number; minute: number } {
  const parts = Object.fromEntries(partsFormatter(tz).formatToParts(instant).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${String(hour).padStart(2, '0')}:${parts.minute}`,
    hour,
    minute: Number(parts.minute),
  };
}

export function todayIn(tz: string, now: Date = new Date()): LocalDate {
  return zonedParts(now, tz).date;
}

export function toUtcDate(d: LocalDate): Date {
  const m = DATE_RE.exec(d);
  if (!m) throw new Error(`Invalid local date: ${d}`);
  return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
}

export function fromUtcDate(d: Date): LocalDate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: LocalDate, n: number): LocalDate {
  const x = toUtcDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUtcDate(x);
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(d: LocalDate): number {
  return toUtcDate(d).getUTCDay();
}

export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((toUtcDate(a).getTime() - toUtcDate(b).getTime()) / 86_400_000);
}

export function minDate(a: LocalDate, b: LocalDate): LocalDate {
  return a < b ? a : b;
}
export function maxDate(a: LocalDate, b: LocalDate): LocalDate {
  return a > b ? a : b;
}

/** Start of the week containing `d`. weekStartsOn: 0 = Sunday, 1 = Monday. */
export function startOfWeek(d: LocalDate, weekStartsOn: 0 | 1): LocalDate {
  const dow = dayOfWeek(d);
  const delta = (dow - weekStartsOn + 7) % 7;
  return addDays(d, -delta);
}

export function startOfMonth(d: LocalDate): LocalDate {
  return `${d.slice(0, 7)}-01`;
}

export function endOfMonth(d: LocalDate): LocalDate {
  const x = toUtcDate(startOfMonth(d));
  x.setUTCMonth(x.getUTCMonth() + 1);
  x.setUTCDate(0);
  return fromUtcDate(x);
}

/** Inclusive list of dates from `from` to `to`. */
export function eachDay(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  if (from > to) return out;
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const DAY_BITS = [1, 2, 4, 8, 16, 32, 64] as const; // Sun..Sat
export const ALL_DAYS_MASK = 127;
export const WEEKDAYS_MASK = 2 | 4 | 8 | 16 | 32;

export function maskIncludes(mask: number, d: LocalDate): boolean {
  return (mask & DAY_BITS[dayOfWeek(d)]!) !== 0;
}

export function maskToDays(mask: number): number[] {
  return DAY_BITS.flatMap((bit, i) => ((mask & bit) !== 0 ? [i] : []));
}

export function daysToMask(days: readonly number[]): number {
  return days.reduce((m, d) => m | DAY_BITS[d]!, 0);
}
