import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  focusXp,
  generateWeeklyChallenges,
  levelForXp,
  satisfiedAchievements,
  xpForLevel,
} from '../../backend/src/domain/gamification.js';
import { type DayOccurrence } from '../../backend/src/domain/habits.js';
import { generateInsights, type InsightHabitInput } from '../../backend/src/domain/insights.js';
import { addDays, dayOfWeek, eachDay } from '../../backend/src/lib/dates.js';

test('level curve', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(xpForLevel), [0, 100, 300, 600, 1000]);
  assert.equal(levelForXp(0).level, 1);
  assert.equal(levelForXp(99).level, 1);
  assert.equal(levelForXp(100).level, 2);
  const l = levelForXp(450);
  assert.equal(l.level, 3);
  assert.equal(l.progress, 0.5);
});

test('focus XP is proportional and capped', () => {
  assert.equal(focusXp(299), 0);
  assert.equal(focusXp(25 * 60), 5);
  assert.equal(focusXp(10 * 3600), 12);
});

test('achievement rules', () => {
  const base = {
    totalMet: 0,
    bestCurrentStreak: 0,
    distinctCategoriesCompleted: 0,
    comeback: false,
    journalEntries: 0,
    moodDays: 0,
    focusSessionsCompleted: 0,
    goalsCompleted: 0,
  };
  assert.deepEqual(satisfiedAchievements(base), []);
  assert.deepEqual(satisfiedAchievements({ ...base, totalMet: 1 }), ['first_step']);
  assert.deepEqual(
    satisfiedAchievements({ ...base, totalMet: 100, bestCurrentStreak: 30, distinctCategoriesCompleted: 5 }).sort(),
    ['century', 'first_step', 'foundation', 'renaissance', 'unbreakable'],
  );
});

test('weekly challenges scale to the user and are deterministic', () => {
  const a = generateWeeklyChallenges('2026-11-23', 20, 3);
  const b = generateWeeklyChallenges('2026-11-23', 20, 3);
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
  assert.equal(a[0]!.code, 'consistency');
  assert.equal(a[0]!.target, 14);
  assert.equal(generateWeeklyChallenges('2026-11-23', 1, 0)[0]!.target, 3); // floor
  assert.notDeepEqual(generateWeeklyChallenges('2026-11-30', 20, 3).slice(1), a.slice(1)); // rotates
});

function days(from: string, to: string, f: (d: string) => DayOccurrence['status'], value = 1): DayOccurrence[] {
  return eachDay(from, to).map((date) => ({ date, status: f(date), value: f(date) === 'met' ? value : 0 }));
}

const today = '2026-11-28';
const from = addDays(today, -55);

test('insights: no data → no insights (never fabricated)', () => {
  assert.deepEqual(generateInsights([], [], today), []);
  const h: InsightHabitInput = { id: 'r', name: 'Reading', type: 'boolean', targetValue: 1, unit: null, days: days(addDays(today, -2), today, () => 'met'), weeks: [] };
  assert.deepEqual(generateInsights([h], [], today), []); // too little data for any rule
});

test('insights: weekday pattern with evidence', () => {
  const h: InsightHabitInput = {
    id: 'r',
    name: 'Reading',
    type: 'boolean',
    targetValue: 1,
    unit: null,
    days: days(from, today, (d) => ([0, 6].includes(dayOfWeek(d)) ? 'missed' : 'met')),
    weeks: [],
  };
  const out = generateInsights([h], [], today);
  const p = out.find((i) => i.rule === 'weekday_pattern');
  assert.ok(p);
  assert.equal(p.message, 'You complete your reading habit more consistently on weekdays.');
  assert.match(p.evidence, /Weekdays 100%/);
});

test('insights: target adjustment suggestion for a too-ambitious measurable habit', () => {
  const h: InsightHabitInput = {
    id: 's',
    name: 'Study',
    type: 'duration',
    targetValue: 120,
    unit: 'minutes',
    days: eachDay(from, today).map((date) => ({ date, status: 'missed' as const, value: 70 })),
    weeks: [],
  };
  const t = generateInsights([h], [], today).find((i) => i.rule === 'target_adjust');
  assert.ok(t);
  assert.equal(t.metrics.suggested, 70);
  assert.match(t.message, /reducing your study target temporarily to 70 minutes/);
});

test('insights: week-over-week improvement', () => {
  const h: InsightHabitInput = {
    id: 'e',
    name: 'Exercise',
    type: 'boolean',
    targetValue: 1,
    unit: null,
    days: days(addDays(today, -13), today, (d) => (d > addDays(today, -7) ? 'met' : d < addDays(today, -10) ? 'missed' : 'met')),
    weeks: [],
  };
  const t = generateInsights([h], [], today).find((i) => i.rule === 'week_trend');
  assert.ok(t);
  assert.equal(t.message, 'Your exercise consistency improved compared with last week.');
});
