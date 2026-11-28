/**
 * Pure habit-evaluation logic: schedules, occurrences, streaks and completion rates.
 *
 * Key rule: streaks are counted over *scheduled occurrences*, never over raw calendar
 * days. A Mon/Wed/Fri habit completed every Mon/Wed/Fri has an unbroken streak; a
 * "4× per week" habit is evaluated per week. Paused periods and explicitly skipped
 * occurrences are neutral — they neither extend nor break a streak — so taking a break
 * is never punished. Today's unfinished occurrence is "pending", not "missed".
 */
import {
  type LocalDate,
  addDays,
  eachDay,
  maskIncludes,
  maxDate,
  minDate,
  startOfWeek,
} from '../lib/dates.js';

export type HabitType = 'boolean' | 'numeric' | 'duration' | 'negative' | 'weekly_target';
export type Frequency = 'daily' | 'custom' | 'weekly';
export type HabitStatus = 'active' | 'paused' | 'archived';

export interface ScheduleVersion {
  frequency: Frequency;
  daysMask: number;
  timesPerWeek: number | null;
  effectiveFrom: LocalDate;
}

export interface PausePeriod {
  startDate: LocalDate;
  endDate: LocalDate | null;
}

export interface HabitDefinition {
  id: string;
  type: HabitType;
  targetValue: number;
  startDate: LocalDate;
  status: HabitStatus;
  schedules: ScheduleVersion[];
  pauses: PausePeriod[];
}

export interface CompletionRecord {
  localDate: LocalDate;
  value: number;
  status: 'done' | 'skipped';
}

export type OccurrenceStatus = 'met' | 'missed' | 'skipped' | 'pending' | 'none';

export interface DayOccurrence {
  date: LocalDate;
  status: OccurrenceStatus;
  value: number;
}

export interface WeekOccurrence {
  weekStart: LocalDate;
  status: OccurrenceStatus;
  count: number;
  required: number;
}

export interface StreakResult {
  current: number;
  longest: number;
  unit: 'day' | 'week';
}

export function isWeekly(habit: HabitDefinition, onDate?: LocalDate): boolean {
  const s = onDate ? scheduleOn(habit, onDate) : habit.schedules.at(-1);
  return (s ?? habit.schedules.at(-1))?.frequency === 'weekly';
}

/** The schedule version in effect on a date (versions sorted ascending by effectiveFrom). */
export function scheduleOn(habit: HabitDefinition, date: LocalDate): ScheduleVersion | undefined {
  let found: ScheduleVersion | undefined;
  for (const s of habit.schedules) {
    if (s.effectiveFrom <= date) found = s;
    else break;
  }
  // A date before the first version but on/after the start date uses the first version.
  if (!found && date >= habit.startDate) found = habit.schedules[0];
  return found;
}

export function isPaused(habit: HabitDefinition, date: LocalDate): boolean {
  return habit.pauses.some((p) => p.startDate <= date && (p.endDate === null || date <= p.endDate));
}

/** Whether a single day's record satisfies the habit's per-day target. */
export function meetsTarget(habit: Pick<HabitDefinition, 'type' | 'targetValue'>, c: CompletionRecord | undefined): boolean {
  if (!c || c.status !== 'done') return false;
  switch (habit.type) {
    case 'numeric':
    case 'duration':
      return c.value >= habit.targetValue;
    default:
      return c.value > 0;
  }
}

/** Is a specific day a scheduled occurrence of a daily/custom habit? */
export function isScheduledDay(habit: HabitDefinition, date: LocalDate): boolean {
  if (date < habit.startDate || isPaused(habit, date)) return false;
  const s = scheduleOn(habit, date);
  if (!s || s.frequency === 'weekly') return false;
  return s.frequency === 'daily' || maskIncludes(s.daysMask, date);
}

export function indexCompletions(records: readonly CompletionRecord[]): Map<LocalDate, CompletionRecord> {
  return new Map(records.map((r) => [r.localDate, r]));
}

/** Day-by-day evaluation for daily/custom habits (weekly days evaluate as 'none'). */
export function evaluateDays(
  habit: HabitDefinition,
  completions: Map<LocalDate, CompletionRecord>,
  from: LocalDate,
  to: LocalDate,
  today: LocalDate,
): DayOccurrence[] {
  const start = maxDate(from, habit.startDate);
  const end = minDate(to, today);
  return eachDay(start, end).map((date) => {
    const c = completions.get(date);
    const value = c?.status === 'done' ? c.value : 0;
    if (!isScheduledDay(habit, date)) return { date, status: 'none', value };
    if (c?.status === 'skipped') return { date, status: 'skipped', value };
    if (meetsTarget(habit, c)) return { date, status: 'met', value };
    return { date, status: date === today ? 'pending' : 'missed', value };
  });
}

/** Week-by-week evaluation for weekly-target habits. */
export function evaluateWeeks(
  habit: HabitDefinition,
  completions: Map<LocalDate, CompletionRecord>,
  from: LocalDate,
  to: LocalDate,
  today: LocalDate,
  weekStartsOn: 0 | 1,
): WeekOccurrence[] {
  const out: WeekOccurrence[] = [];
  const end = minDate(to, today);
  for (let ws = startOfWeek(maxDate(from, habit.startDate), weekStartsOn); ws <= end; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    const days = eachDay(maxDate(ws, habit.startDate), we).filter((d) => !isPaused(habit, d));
    const sched = scheduleOn(habit, maxDate(ws, habit.startDate));
    if (!sched || sched.frequency !== 'weekly' || days.length === 0) {
      out.push({ weekStart: ws, status: 'none', count: 0, required: 0 });
      continue;
    }
    // A partial first week (or a week shortened by a pause) asks for proportionally less.
    const required = Math.min(sched.timesPerWeek ?? 1, days.length);
    let count = 0;
    let skips = 0;
    for (const d of days) {
      const c = completions.get(d);
      if (meetsTarget(habit, c)) count += 1;
      else if (c?.status === 'skipped') skips += 1;
    }
    let status: OccurrenceStatus;
    if (count >= required) status = 'met';
    else if (we >= today) status = 'pending';
    else if (count + skips >= required) status = 'skipped';
    else status = 'missed';
    out.push({ weekStart: ws, status, count, required });
  }
  return out;
}

/** Generic streak over an ordered list of occurrence statuses. */
export function streakFromStatuses(statuses: readonly OccurrenceStatus[]): { current: number; longest: number } {
  let longest = 0;
  let run = 0;
  for (const s of statuses) {
    if (s === 'met') {
      run += 1;
      longest = Math.max(longest, run);
    } else if (s === 'missed') {
      run = 0;
    }
  }
  let current = 0;
  for (let i = statuses.length - 1; i >= 0; i -= 1) {
    const s = statuses[i]!;
    if (s === 'met') current += 1;
    else if (s === 'missed') break;
    // 'none' | 'skipped' | 'pending' are neutral.
  }
  return { current, longest };
}

export function computeStreak(
  habit: HabitDefinition,
  completions: Map<LocalDate, CompletionRecord>,
  today: LocalDate,
  weekStartsOn: 0 | 1,
): StreakResult {
  if (isWeekly(habit, today)) {
    const weeks = evaluateWeeks(habit, completions, habit.startDate, today, today, weekStartsOn);
    return { ...streakFromStatuses(weeks.map((w) => w.status)), unit: 'week' };
  }
  const days = evaluateDays(habit, completions, habit.startDate, today, today);
  return { ...streakFromStatuses(days.map((d) => d.status)), unit: 'day' };
}

export interface RateResult {
  met: number;
  missed: number;
  skipped: number;
  pending: number;
  /** met / (met + missed); null when there were no decided occurrences. */
  rate: number | null;
}

export function completionRate(statuses: readonly OccurrenceStatus[]): RateResult {
  const r = { met: 0, missed: 0, skipped: 0, pending: 0 };
  for (const s of statuses) if (s !== 'none') r[s] += 1;
  const decided = r.met + r.missed;
  return { ...r, rate: decided === 0 ? null : r.met / decided };
}

/** Number of consecutive missed occurrences immediately before `date` (for "The Comeback"). */
export function missesBefore(habit: HabitDefinition, completions: Map<LocalDate, CompletionRecord>, date: LocalDate, weekStartsOn: 0 | 1): number {
  const lookbackStart = maxDate(habit.startDate, addDays(date, -60));
  const statuses = isWeekly(habit, date)
    ? evaluateWeeks(habit, completions, lookbackStart, addDays(startOfWeek(date, weekStartsOn), -1), date, weekStartsOn).map((w) => w.status)
    : evaluateDays(habit, completions, lookbackStart, addDays(date, -1), date).map((d) => d.status);
  let misses = 0;
  for (let i = statuses.length - 1; i >= 0; i -= 1) {
    const s = statuses[i]!;
    if (s === 'missed') misses += 1;
    else if (s === 'met') break;
  }
  return misses;
}

export interface TodayState {
  scheduledToday: boolean;
  value: number;
  target: number;
  done: boolean;
  skipped: boolean;
  weekly?: { count: number; required: number; weekStart: LocalDate };
}

/** What the dashboard shows for a habit today. */
export function todayState(
  habit: HabitDefinition,
  completions: Map<LocalDate, CompletionRecord>,
  today: LocalDate,
  weekStartsOn: 0 | 1,
): TodayState {
  const c = completions.get(today);
  const value = c?.status === 'done' ? c.value : 0;
  const base = {
    value,
    target: habit.type === 'numeric' || habit.type === 'duration' ? habit.targetValue : 1,
    done: meetsTarget(habit, c),
    skipped: c?.status === 'skipped',
  };
  if (habit.status !== 'active') return { ...base, scheduledToday: false };
  if (isWeekly(habit, today)) {
    const [week] = evaluateWeeks(habit, completions, startOfWeek(today, weekStartsOn), today, today, weekStartsOn);
    if (!week || week.required === 0) return { ...base, scheduledToday: false };
    // Weekly habits stay on today's list until the week's target is reached (or it was logged today).
    const scheduledToday = !isPaused(habit, today) && (week.count < week.required || base.done);
    return { ...base, scheduledToday, weekly: { count: week.count, required: week.required, weekStart: week.weekStart } };
  }
  return { ...base, scheduledToday: isScheduledDay(habit, today) };
}
