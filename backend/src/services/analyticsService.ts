/**
 * Analytics — every number is computed from the user's real records in the database.
 * Occurrence-level metrics (rates, streaks) are evaluated in TypeScript with the domain
 * rules; aggregate counts (category distribution, totals) use SQL GROUP BY queries.
 */
import {
  type DayOccurrence,
  completionRate,
  computeStreak,
  evaluateDays,
  evaluateWeeks,
  isWeekly,
  meetsTarget,
} from '../domain/habits.js';
import { type LocalDate, addDays, dayOfWeek, eachDay, maxDate, startOfMonth, startOfWeek } from '../lib/dates.js';
import { notFound } from '../lib/errors.js';
import { completionsRepo } from '../repositories/habits.js';
import { focusRepo, moodRepo } from '../repositories/wellbeing.js';
import { type Ctx, type HabitData, loadHabitData, userScope, type UserScope } from './context.js';

export interface DayBucket {
  date: LocalDate;
  scheduled: number;
  met: number;
}

/** Per-day scheduled vs met counts across all habits (weekly habits count on days they were done). */
export function dailyBuckets(
  data: HabitData,
  scope: UserScope,
  from: LocalDate,
  to: LocalDate,
  habitIds?: Set<string>,
  includePending = false,
): DayBucket[] {
  const buckets = new Map<LocalDate, DayBucket>(eachDay(from, to).map((d) => [d, { date: d, scheduled: 0, met: 0 }]));
  for (const b of data.bundles) {
    if (habitIds && !habitIds.has(b.row.Id)) continue;
    const comps = data.completions.get(b.row.Id)!;
    if (isWeekly(b.def, to)) {
      for (const [d, c] of comps) {
        const bucket = buckets.get(d);
        if (bucket && meetsTarget(b.def, c)) (bucket.scheduled += 1), (bucket.met += 1);
      }
      continue;
    }
    for (const o of evaluateDays(b.def, comps, from, to, scope.today)) {
      const bucket = buckets.get(o.date)!;
      if (o.status === 'met') (bucket.scheduled += 1), (bucket.met += 1);
      else if (o.status === 'missed') bucket.scheduled += 1;
      else if (o.status === 'pending' && includePending) bucket.scheduled += 1;
    }
  }
  return [...buckets.values()];
}

const rate = (met: number, scheduled: number) => (scheduled === 0 ? null : met / scheduled);

function groupBuckets(buckets: DayBucket[], keyOf: (d: LocalDate) => string) {
  const m = new Map<string, { key: string; scheduled: number; met: number }>();
  for (const b of buckets) {
    const k = keyOf(b.date);
    const e = m.get(k) ?? { key: k, scheduled: 0, met: 0 };
    e.scheduled += b.scheduled;
    e.met += b.met;
    m.set(k, e);
  }
  return [...m.values()].map((e) => ({ ...e, rate: rate(e.met, e.scheduled) }));
}

export function habitPerformance(data: HabitData, scope: UserScope, from: LocalDate, to: LocalDate) {
  return data.bundles.map((b) => {
    const comps = data.completions.get(b.row.Id)!;
    const weekly = isWeekly(b.def, to);
    const statuses = weekly
      ? evaluateWeeks(b.def, comps, from, to, scope.today, scope.weekStartsOn).map((w) => w.status)
      : evaluateDays(b.def, comps, from, to, scope.today).map((d) => d.status);
    const r = completionRate(statuses);
    const streak = computeStreak(b.def, comps, scope.today, scope.weekStartsOn);
    let misses = 0;
    for (let i = statuses.length - 1; i >= 0; i -= 1) {
      if (statuses[i] === 'missed') misses += 1;
      else if (statuses[i] === 'met') break;
    }
    return {
      habitId: b.row.Id,
      name: b.row.Name,
      icon: b.row.Icon,
      color: b.row.Color,
      categoryId: b.row.CategoryId,
      type: b.row.HabitType,
      status: b.row.Status,
      unit: weekly ? ('week' as const) : ('day' as const),
      met: r.met,
      missed: r.missed,
      skipped: r.skipped,
      rate: r.rate,
      currentStreak: streak.current,
      longestStreak: streak.longest,
      recentMisses: misses,
    };
  });
}

export const analyticsService = {
  async summary(ctx: Ctx, userId: string, range: { from?: LocalDate; to?: LocalDate; habitId?: string; categoryId?: string }) {
    const scope = await userScope(ctx, userId);
    const to = range.to && range.to < scope.today ? range.to : scope.today;
    const from = range.from ?? addDays(to, -29);
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today);
    const filterIds = new Set(
      data.bundles
        .filter((b) => (!range.habitId || b.row.Id === range.habitId) && (!range.categoryId || b.row.CategoryId === range.categoryId))
        .map((b) => b.row.Id),
    );
    const scoped: HabitData = { bundles: data.bundles.filter((b) => filterIds.has(b.row.Id)), completions: data.completions };
    const buckets = dailyBuckets(scoped, scope, from, to);
    const totals = buckets.reduce((a, b) => ({ scheduled: a.scheduled + b.scheduled, met: a.met + b.met }), { scheduled: 0, met: 0 });
    const perf = habitPerformance(scoped, scope, from, to);
    const eligible = perf.filter((p) => p.status !== 'archived' && p.rate !== null && p.met + p.missed >= 5);
    const categories = await completionsRepo.categoryDistribution(ctx.db, userId, from, to);
    const allTime = await completionsRepo.totals(ctx.db, userId);
    const focus = await focusRepo.minutesByDay(ctx.db, userId, from, to);
    const moods = await moodRepo.list(ctx.db, userId, from, to);

    // Day-of-week profile (Mon..Sun or Sun..Sat per preference).
    const dow = Array.from({ length: 7 }, (_, i) => ({ day: i, scheduled: 0, met: 0 }));
    for (const b of buckets) {
      const e = dow[dayOfWeek(b.date)]!;
      e.scheduled += b.scheduled;
      e.met += b.met;
    }

    return {
      range: { from, to, today: scope.today },
      totals: {
        scheduled: totals.scheduled,
        met: totals.met,
        rate: rate(totals.met, totals.scheduled),
        allTimeCompleted: allTime?.Total ?? 0,
        allTimeActiveDays: allTime?.ActiveDays ?? 0,
        focusMinutes: Math.round(focus.reduce((a, f) => a + Number(f.Seconds), 0) / 60),
        averageMood: moods.length ? moods.reduce((a, m) => a + m.Mood, 0) / moods.length : null,
      },
      daily: buckets.map((b) => ({ ...b, rate: rate(b.met, b.scheduled) })),
      weekly: groupBuckets(buckets, (d) => startOfWeek(d, scope.weekStartsOn)).map((w) => ({ weekStart: w.key, scheduled: w.scheduled, met: w.met, rate: w.rate })),
      monthly: groupBuckets(buckets, (d) => d.slice(0, 7)).map((m) => ({ month: m.key, scheduled: m.scheduled, met: m.met, rate: m.rate })),
      dayOfWeek: dow.map((d) => ({ ...d, rate: rate(d.met, d.scheduled) })),
      categories: categories.map((c) => ({ categoryId: c.CategoryId, name: c.Name ?? 'Uncategorised', color: c.Color ?? '#64748b', completions: Number(c.Completions) })),
      habits: perf,
      mostConsistent: [...eligible].sort((a, b) => b.rate! - a.rate! || b.met - a.met).slice(0, 3),
      needsAttention: perf
        .filter((p) => p.status === 'active' && ((p.rate !== null && p.met + p.missed >= 5 && p.rate < 0.5) || p.recentMisses >= 3))
        .sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0))
        .slice(0, 3),
      mood: moods.map((m) => ({ date: m.LocalDate, mood: m.Mood, energy: m.Energy })),
      focus: focus.map((f) => ({ date: f.LocalDate, minutes: Math.round(Number(f.Seconds) / 60), sessions: Number(f.Sessions) })),
    };
  },

  /** GitHub-style heatmap for a 12-month window ending on `to`. */
  async heatmap(ctx: Ctx, userId: string, opts: { year?: number; habitId?: string }) {
    const scope = await userScope(ctx, userId);
    const to = opts.year ? (`${opts.year}-12-31` < scope.today ? `${opts.year}-12-31` : scope.today) : scope.today;
    const from = opts.year ? `${opts.year}-01-01` : addDays(to, -364);
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today);
    const ids = opts.habitId ? new Set([opts.habitId]) : undefined;
    if (opts.habitId && !data.bundles.some((b) => b.row.Id === opts.habitId)) throw notFound('Habit');
    const buckets = dailyBuckets(data, scope, from, to, ids);
    return {
      from,
      to,
      days: buckets.map((b) => ({ date: b.date, met: b.met, scheduled: b.scheduled, rate: rate(b.met, b.scheduled) })),
      totalMet: buckets.reduce((a, b) => a + b.met, 0),
    };
  },

  async habitReport(ctx: Ctx, userId: string, habitId: string, range: { from?: LocalDate; to?: LocalDate }) {
    const scope = await userScope(ctx, userId);
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today, { habitId });
    const b = data.bundles[0];
    if (!b) throw notFound('Habit');
    const to = range.to && range.to < scope.today ? range.to : scope.today;
    const from = maxDate(range.from ?? addDays(to, -89), b.row.StartDate);
    const comps = data.completions.get(b.row.Id)!;
    const weekly = isWeekly(b.def, to);
    const days: DayOccurrence[] = evaluateDays(b.def, comps, from, to, scope.today);
    const weeks = evaluateWeeks(b.def, comps, from, to, scope.today, scope.weekStartsOn);
    const statuses = weekly ? weeks.map((w) => w.status) : days.map((d) => d.status);
    const r = completionRate(statuses);
    const streak = computeStreak(b.def, comps, scope.today, scope.weekStartsOn);
    const dow = Array.from({ length: 7 }, (_, i) => ({ day: i, met: 0, decided: 0 }));
    for (const d of days) {
      if (d.status !== 'met' && d.status !== 'missed') continue;
      const e = dow[dayOfWeek(d.date)]!;
      e.decided += 1;
      if (d.status === 'met') e.met += 1;
    }
    const values = [...comps.values()].filter((c) => c.localDate >= from && c.localDate <= to && c.status === 'done').sort((a, c) => (a.localDate < c.localDate ? -1 : 1));
    return {
      habitId,
      range: { from, to },
      unit: weekly ? 'week' : 'day',
      rate: r.rate,
      met: r.met,
      missed: r.missed,
      skipped: r.skipped,
      currentStreak: streak.current,
      longestStreak: streak.longest,
      days: weekly ? days.map((d) => ({ ...d, status: comps.get(d.date) && meetsTarget(b.def, comps.get(d.date)) ? 'met' : d.status })) : days,
      weeks: weekly ? weeks : [],
      dayOfWeek: dow.map((d) => ({ day: d.day, rate: d.decided ? d.met / d.decided : null, sample: d.decided })),
      values: values.map((v) => ({ date: v.localDate, value: v.value })),
      averageValue: values.length ? values.reduce((a, v) => a + v.value, 0) / values.length : null,
      monthStart: startOfMonth(to),
    };
  },

  /** CSV export of the completion history (spreadsheet-safe). */
  async exportCsv(ctx: Ctx, userId: string, range: { from?: LocalDate; to?: LocalDate }) {
    const scope = await userScope(ctx, userId);
    const to = range.to ?? scope.today;
    const from = range.from ?? '1900-01-01';
    const rows = await ctx.db.all<{ LocalDate: string; Name: string; Category: string | null; HabitType: string; Value: number; TargetValue: number; Unit: string | null; Status: string; Note: string | null }>(
      `SELECT hc.LocalDate, h.Name, c.Name AS Category, h.HabitType, hc.Value, h.TargetValue, h.Unit, hc.Status, hc.Note
         FROM HabitCompletions hc
         JOIN Habits h ON h.Id = hc.HabitId
         LEFT JOIN HabitCategories c ON c.Id = h.CategoryId
        WHERE hc.UserId = @userId AND hc.LocalDate >= @from AND hc.LocalDate <= @to
        ORDER BY hc.LocalDate, h.Name`,
      { userId, from, to },
    );
    const header = ['date', 'habit', 'category', 'type', 'value', 'target', 'unit', 'status', 'target_met', 'note'];
    const lines = [header.join(',')];
    for (const r of rows) {
      const met = r.Status === 'done' && (['numeric', 'duration'].includes(r.HabitType) ? Number(r.Value) >= Number(r.TargetValue) : Number(r.Value) > 0);
      lines.push(
        [r.LocalDate, r.Name, r.Category ?? '', r.HabitType, Number(r.Value), Number(r.TargetValue), r.Unit ?? '', r.Status, met ? 'yes' : 'no', r.Note ?? '']
          .map(csvCell)
          .join(','),
      );
    }
    return lines.join('\r\n') + '\r\n';
  },
};

/** Quotes a CSV cell and neutralises spreadsheet formula injection (=, +, -, @). */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== String(v) ? `"${s.replace(/"/g, '""')}"` : s;
}
