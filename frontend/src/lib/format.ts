export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Parse a 'YYYY-MM-DD' as a calendar date (no time-zone shift). */
export function parseDate(d: string): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, day!));
}
export function fmtDate(d: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(parseDate(d));
}
export function addDays(d: string, n: number) {
  const x = parseDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
export function pct(r: number | null | undefined, empty = '—') {
  return r === null || r === undefined ? empty : `${Math.round(r * 100)}%`;
}
export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}
export function relativeTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (diff < 60) return 'just now';
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (diff < 86400 * 7) return rtf.format(-Math.round(diff / 86400), 'day');
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(iso));
}
export function greeting(timeZone: string) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(new Date()));
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
export function scheduleLabel(s: { frequency: string; days: number[]; timesPerWeek: number | null }) {
  if (s.frequency === 'weekly') return `${s.timesPerWeek}× per week`;
  if (s.frequency === 'daily' || s.days.length === 7) return 'Every day';
  const key = s.days.join(',');
  if (key === '1,2,3,4,5') return 'Weekdays';
  if (key === '0,6') return 'Weekends';
  return s.days.map((d) => DAY_SHORT[d]).join(', ');
}
export function targetLabel(h: { type: string; targetValue: number; unit: string | null }) {
  if (h.type === 'duration') return h.targetValue >= 60 && h.targetValue % 60 === 0 ? `${h.targetValue / 60} h` : `${h.targetValue} min`;
  if (h.type === 'numeric') return `${h.targetValue} ${h.unit ?? ''}`.trim();
  return null;
}
export const HABIT_TYPE_LABEL: Record<string, string> = {
  boolean: 'Yes / no',
  numeric: 'Count',
  duration: 'Time',
  negative: 'Avoid',
  weekly_target: 'Weekly target',
};
export function clsx(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(' ');
}
export function streakText(s: { current: number; unit: 'day' | 'week' }) {
  return `${s.current} ${s.unit}${s.current === 1 ? '' : 's'}`;
}
export function downloadUrl(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
