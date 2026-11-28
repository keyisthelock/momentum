/**
 * Momentum Insights — a deterministic, explainable insights engine.
 *
 * Every insight is produced by a named rule with explicit minimum-sample thresholds, and
 * carries the evidence (numbers and sample sizes) it was derived from. If the data does
 * not support a statement, no statement is made: nothing here is generated or guessed.
 */
import { type LocalDate, addDays, dayOfWeek } from '../lib/dates.js';
import { type DayOccurrence, type HabitType, type WeekOccurrence, completionRate } from './habits.js';

export interface InsightHabitInput {
  id: string;
  name: string;
  type: HabitType;
  targetValue: number;
  unit: string | null;
  /** Daily evaluation for the analysis window (empty for weekly-target habits). */
  days: DayOccurrence[];
  /** Weekly evaluation (weekly-target habits only). */
  weeks: WeekOccurrence[];
}

export interface Insight {
  id: string;
  rule: 'weekday_pattern' | 'week_trend' | 'target_adjust' | 'best_day' | 'struggling' | 'most_consistent' | 'mood_link' | 'weekly_target';
  tone: 'positive' | 'neutral' | 'suggestion';
  title: string;
  message: string;
  evidence: string;
  habitId?: string;
  metrics: Record<string, number>;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pct = (r: number) => `${Math.round(r * 100)}%`;

function rateOf(days: DayOccurrence[]) {
  return completionRate(days.map((d) => d.status));
}

function niceTarget(avg: number, type: HabitType): number {
  if (type === 'duration') return Math.max(5, Math.floor(avg / 5) * 5); // minutes, in steps of 5
  if (avg >= 10) return Math.floor(avg);
  return Math.max(1, Math.floor(avg * 2) / 2);
}

export function generateInsights(
  habits: InsightHabitInput[],
  moods: { date: LocalDate; mood: number }[],
  today: LocalDate,
): Insight[] {
  const out: Insight[] = [];
  const daily = habits.filter((h) => h.days.length > 0);

  for (const h of daily) {
    // Rule: weekday vs weekend pattern (last 8 weeks).
    const weekday = h.days.filter((d) => ![0, 6].includes(dayOfWeek(d.date)));
    const weekend = h.days.filter((d) => [0, 6].includes(dayOfWeek(d.date)));
    const wd = rateOf(weekday);
    const we = rateOf(weekend);
    if (wd.rate !== null && we.rate !== null && wd.met + wd.missed >= 8 && we.met + we.missed >= 4 && Math.abs(wd.rate - we.rate) >= 0.2) {
      const better = wd.rate > we.rate ? 'weekdays' : 'weekends';
      out.push({
        id: `weekday_pattern:${h.id}`,
        rule: 'weekday_pattern',
        tone: 'neutral',
        habitId: h.id,
        title: `${h.name}: a ${better === 'weekdays' ? 'weekday' : 'weekend'} habit`,
        message: `You complete your ${h.name.toLowerCase()} habit more consistently on ${better}.`,
        evidence: `Weekdays ${pct(wd.rate)} (${wd.met}/${wd.met + wd.missed}) vs weekends ${pct(we.rate)} (${we.met}/${we.met + we.missed}) over the last 8 weeks.`,
        metrics: { weekdayRate: wd.rate, weekendRate: we.rate, weekdaySample: wd.met + wd.missed, weekendSample: we.met + we.missed },
      });
    }

    // Rule: this week vs last week (rolling 7-day windows).
    const thisWeek = rateOf(h.days.filter((d) => d.date > addDays(today, -7)));
    const lastWeek = rateOf(h.days.filter((d) => d.date <= addDays(today, -7) && d.date > addDays(today, -14)));
    if (thisWeek.rate !== null && lastWeek.rate !== null && thisWeek.met + thisWeek.missed >= 3 && lastWeek.met + lastWeek.missed >= 3) {
      const delta = thisWeek.rate - lastWeek.rate;
      if (delta >= 0.15) {
        out.push({
          id: `week_trend:${h.id}`,
          rule: 'week_trend',
          tone: 'positive',
          habitId: h.id,
          title: `${h.name} is trending up`,
          message: `Your ${h.name.toLowerCase()} consistency improved compared with last week.`,
          evidence: `${pct(thisWeek.rate)} over the past 7 days vs ${pct(lastWeek.rate)} the week before.`,
          metrics: { thisWeekRate: thisWeek.rate, lastWeekRate: lastWeek.rate },
        });
      } else if (delta <= -0.25) {
        out.push({
          id: `week_trend:${h.id}`,
          rule: 'week_trend',
          tone: 'suggestion',
          habitId: h.id,
          title: `${h.name} dipped this week`,
          message: `${h.name} was harder to keep up this week. That's normal — consider a smaller version for a few days.`,
          evidence: `${pct(thisWeek.rate)} over the past 7 days vs ${pct(lastWeek.rate)} the week before.`,
          metrics: { thisWeekRate: thisWeek.rate, lastWeekRate: lastWeek.rate },
        });
      }
    }

    // Rule: target looks too ambitious (measurable habits, last 28 days).
    if (h.type === 'numeric' || h.type === 'duration') {
      const recent = h.days.filter((d) => d.date > addDays(today, -28) && d.status !== 'none' && d.status !== 'pending');
      const r = rateOf(recent);
      const logged = recent.filter((d) => d.value > 0);
      if (r.rate !== null && r.met + r.missed >= 10 && r.rate < 0.4 && logged.length >= 5) {
        const avg = logged.reduce((a, d) => a + d.value, 0) / logged.length;
        const ratio = avg / h.targetValue;
        const suggested = niceTarget(avg, h.type);
        if (ratio >= 0.3 && ratio < 0.95 && suggested < h.targetValue) {
          const unit = h.type === 'duration' ? 'minutes' : (h.unit ?? '');
          out.push({
            id: `target_adjust:${h.id}`,
            rule: 'target_adjust',
            tone: 'suggestion',
            habitId: h.id,
            title: `Make ${h.name} easier to win`,
            message: `Consider reducing your ${h.name.toLowerCase()} target temporarily to ${suggested} ${unit} if it feels difficult to maintain.`.replace(/\s+/g, ' '),
            evidence: `Target met on ${r.met} of ${r.met + r.missed} scheduled days (${pct(r.rate)}); on days you logged it you averaged ${Math.round(avg * 10) / 10} of ${h.targetValue} ${unit}.`.replace(/\s+/g, ' '),
            metrics: { rate: r.rate, average: avg, target: h.targetValue, suggested },
          });
        }
      }
    }

    // Rule: several consecutive recent misses.
    let misses = 0;
    for (let i = h.days.length - 1; i >= 0; i -= 1) {
      const s = h.days[i]!.status;
      if (s === 'missed') misses += 1;
      else if (s === 'met') break;
    }
    if (misses >= 3) {
      out.push({
        id: `struggling:${h.id}`,
        rule: 'struggling',
        tone: 'suggestion',
        habitId: h.id,
        title: `Restart ${h.name} small`,
        message: `${h.name} has slipped for a few scheduled days. A two-minute version today counts — or pause it with no penalty.`,
        evidence: `${misses} scheduled occurrences missed in a row.`,
        metrics: { consecutiveMisses: misses },
      });
    }

    // Rule: most consistent.
    const all = rateOf(h.days);
    if (all.rate !== null && all.met + all.missed >= 14 && all.rate >= 0.8) {
      out.push({
        id: `most_consistent:${h.id}`,
        rule: 'most_consistent',
        tone: 'positive',
        habitId: h.id,
        title: `${h.name} is rock solid`,
        message: `You've kept ${h.name.toLowerCase()} going on ${pct(all.rate)} of scheduled days.`,
        evidence: `${all.met} of ${all.met + all.missed} scheduled days over the last 8 weeks.`,
        metrics: { rate: all.rate, sample: all.met + all.missed },
      });
    }
  }

  // Weekly-target habits.
  for (const h of habits.filter((x) => x.weeks.length > 0)) {
    const r = completionRate(h.weeks.map((w) => w.status));
    if (r.rate !== null && r.met + r.missed >= 4) {
      out.push({
        id: `weekly_target:${h.id}`,
        rule: 'weekly_target',
        tone: r.rate >= 0.6 ? 'positive' : 'suggestion',
        habitId: h.id,
        title: `${h.name}: ${r.met} of ${r.met + r.missed} weeks on target`,
        message:
          r.rate >= 0.6
            ? `You've hit your weekly ${h.name.toLowerCase()} target in most recent weeks.`
            : `Your weekly ${h.name.toLowerCase()} target has been hard to reach — try one fewer time per week for a while.`,
        evidence: `Weekly target reached in ${r.met} of the last ${r.met + r.missed} completed weeks.`,
        metrics: { rate: r.rate, sample: r.met + r.missed },
      });
    }
  }

  // Rule: strongest day of the week across daily habits.
  const byDow = Array.from({ length: 7 }, () => ({ met: 0, decided: 0 }));
  let totalMet = 0;
  let totalDecided = 0;
  for (const h of daily) {
    for (const d of h.days) {
      if (d.status !== 'met' && d.status !== 'missed') continue;
      const b = byDow[dayOfWeek(d.date)]!;
      b.decided += 1;
      totalDecided += 1;
      if (d.status === 'met') {
        b.met += 1;
        totalMet += 1;
      }
    }
  }
  if (totalDecided >= 28) {
    const overall = totalMet / totalDecided;
    const eligible = byDow.map((b, i) => ({ i, rate: b.decided >= 4 ? b.met / b.decided : -1, n: b.decided })).filter((x) => x.rate >= 0);
    const best = eligible.sort((a, b) => b.rate - a.rate)[0];
    if (best && best.rate - overall >= 0.12) {
      out.push({
        id: 'best_day',
        rule: 'best_day',
        tone: 'neutral',
        title: `${DAY_NAMES[best.i]} is your strongest day`,
        message: `You complete the most of your scheduled habits on ${DAY_NAMES[best.i]}s — a good day to try something new.`,
        evidence: `${pct(best.rate)} on ${DAY_NAMES[best.i]}s (${best.n} scheduled) vs ${pct(overall)} overall.`,
        metrics: { bestDay: best.i, bestRate: best.rate, overallRate: overall },
      });
    }
  }

  // Rule: mood and completion move together (correlation only — stated as such).
  if (moods.length > 0 && daily.length > 0) {
    const dayRate = new Map<LocalDate, { met: number; decided: number }>();
    for (const h of daily)
      for (const d of h.days) {
        if (d.status !== 'met' && d.status !== 'missed') continue;
        const e = dayRate.get(d.date) ?? { met: 0, decided: 0 };
        e.decided += 1;
        if (d.status === 'met') e.met += 1;
        dayRate.set(d.date, e);
      }
    const high: number[] = [];
    const low: number[] = [];
    for (const m of moods) {
      const e = dayRate.get(m.date);
      if (!e || e.decided === 0) continue;
      if (m.mood >= 4) high.push(e.met / e.decided);
      else if (m.mood <= 2) low.push(e.met / e.decided);
    }
    if (high.length >= 5 && low.length >= 3) {
      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      const hi = avg(high);
      const lo = avg(low);
      if (hi - lo >= 0.15) {
        out.push({
          id: 'mood_link',
          rule: 'mood_link',
          tone: 'neutral',
          title: 'Mood and momentum move together',
          message: 'On days you feel good, you tend to complete more habits. On harder days, a lighter plan may help.',
          evidence: `${pct(hi)} completion on ${high.length} days rated 4–5 vs ${pct(lo)} on ${low.length} days rated 1–2. This is a correlation, not proof of cause.`,
          metrics: { highMoodRate: hi, lowMoodRate: lo, highDays: high.length, lowDays: low.length },
        });
      }
    }
  }

  const order: Record<Insight['tone'], number> = { suggestion: 0, positive: 1, neutral: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
