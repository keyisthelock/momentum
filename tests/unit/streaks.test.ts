import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type CompletionRecord,
  type HabitDefinition,
  computeStreak,
  evaluateDays,
  evaluateWeeks,
  indexCompletions,
  meetsTarget,
  missesBefore,
  todayState,
} from '../../backend/src/domain/habits.js';
import { addDays, daysToMask, eachDay } from '../../backend/src/lib/dates.js';

function habit(over: Partial<HabitDefinition> = {}): HabitDefinition {
  return {
    id: 'h1',
    type: 'boolean',
    targetValue: 1,
    startDate: '2026-11-01',
    status: 'active',
    schedules: [{ frequency: 'daily', daysMask: 127, timesPerWeek: null, effectiveFrom: '2026-11-01' }],
    pauses: [],
    ...over,
  };
}
const done = (localDate: string, value = 1): CompletionRecord => ({ localDate, value, status: 'done' });
const idx = (dates: string[], value = 1) => indexCompletions(dates.map((d) => done(d, value)));

test('daily streak counts consecutive days and today is pending, not missed', () => {
  const h = habit();
  const c = idx(eachDay('2026-11-20', '2026-11-27'));
  // Today (28th) not done yet → current streak still 8.
  assert.deepEqual(computeStreak(h, c, '2026-11-28', 1), { current: 8, longest: 8, unit: 'day' });
  c.set('2026-11-28', done('2026-11-28'));
  assert.equal(computeStreak(h, c, '2026-11-28', 1).current, 9);
});

test('a missed past day breaks the current streak but longest is preserved', () => {
  const h = habit();
  const c = idx([...eachDay('2026-11-01', '2026-11-10'), ...eachDay('2026-11-12', '2026-11-14')]);
  const s = computeStreak(h, c, '2026-11-14', 1);
  assert.equal(s.current, 3);
  assert.equal(s.longest, 10);
});

test('custom schedules: unscheduled days never break a streak', () => {
  // Mon/Wed/Fri only. 2026-11-02 is a Monday.
  const h = habit({ schedules: [{ frequency: 'custom', daysMask: daysToMask([1, 3, 5]), timesPerWeek: null, effectiveFrom: '2026-11-01' }] });
  const c = idx(['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09', '2026-11-11', '2026-11-13']);
  // Evaluated on Sunday 15th: six scheduled occurrences, all met.
  assert.deepEqual(computeStreak(h, c, '2026-11-15', 1), { current: 6, longest: 6, unit: 'day' });
  // Missing Monday 16th (evaluated on Tue 17th) breaks it.
  assert.equal(computeStreak(h, c, '2026-11-17', 1).current, 0);
});

test('skipped occurrences and pauses are neutral', () => {
  const h = habit({ pauses: [{ startDate: '2026-11-05', endDate: '2026-11-08' }] });
  const c = indexCompletions([
    ...eachDay('2026-11-01', '2026-11-04').map((d) => done(d)),
    { localDate: '2026-11-09', value: 0, status: 'skipped' },
    ...eachDay('2026-11-10', '2026-11-12').map((d) => done(d)),
  ]);
  // 4 done, pause (neutral), skip (neutral), 3 done → 7 consecutive.
  assert.equal(computeStreak(h, c, '2026-11-12', 1).current, 7);
});

test('an open pause (habit currently paused) does not decay the streak', () => {
  const h = habit({ status: 'paused', pauses: [{ startDate: '2026-11-06', endDate: null }] });
  const c = idx(eachDay('2026-11-01', '2026-11-05'));
  assert.equal(computeStreak(h, c, '2026-11-28', 1).current, 5);
});

test('measurable habits only count when the target is reached', () => {
  const h = habit({ type: 'numeric', targetValue: 8 });
  assert.equal(meetsTarget(h, done('2026-11-01', 7)), false);
  assert.equal(meetsTarget(h, done('2026-11-01', 8)), true);
  const c = indexCompletions([done('2026-11-01', 8), done('2026-11-02', 5), done('2026-11-03', 9)]);
  const days = evaluateDays(h, c, '2026-11-01', '2026-11-03', '2026-11-04');
  assert.deepEqual(days.map((d) => d.status), ['met', 'missed', 'met']);
});

test('schedule versions: history is evaluated against the schedule in effect at the time', () => {
  // Daily until the 9th, then weekends only (Sat/Sun) from the 10th.
  const h = habit({
    schedules: [
      { frequency: 'daily', daysMask: 127, timesPerWeek: null, effectiveFrom: '2026-11-01' },
      { frequency: 'custom', daysMask: daysToMask([0, 6]), timesPerWeek: null, effectiveFrom: '2026-11-10' },
    ],
  });
  const c = idx([...eachDay('2026-11-01', '2026-11-09'), '2026-11-14', '2026-11-15']);
  // Weekdays 10–13 are unscheduled under the new schedule → streak 9 + 2 = 11.
  assert.equal(computeStreak(h, c, '2026-11-16', 1).current, 11);
});

test('weekly target habits are evaluated per week', () => {
  const h = habit({
    type: 'weekly_target',
    startDate: '2026-11-02', // Monday
    schedules: [{ frequency: 'weekly', daysMask: 127, timesPerWeek: 3, effectiveFrom: '2026-11-02' }],
  });
  const c = idx(['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-10', '2026-11-12', '2026-11-13', '2026-11-17']);
  const weeks = evaluateWeeks(h, c, h.startDate, '2026-11-18', '2026-11-18', 1);
  assert.deepEqual(weeks.map((w) => [w.weekStart, w.status, w.count]), [
    ['2026-11-02', 'met', 3],
    ['2026-11-09', 'met', 3],
    ['2026-11-16', 'pending', 1],
  ]);
  assert.deepEqual(computeStreak(h, c, '2026-11-18', 1), { current: 2, longest: 2, unit: 'week' });
  // A week that ended below target is missed.
  assert.equal(computeStreak(h, c, '2026-11-24', 1).current, 0);
});

test('weekly target: a partial first week asks for proportionally less', () => {
  const h = habit({
    type: 'weekly_target',
    startDate: '2026-11-07', // Saturday — only 2 days left in a Monday-start week
    schedules: [{ frequency: 'weekly', daysMask: 127, timesPerWeek: 4, effectiveFrom: '2026-11-07' }],
  });
  const c = idx(['2026-11-07', '2026-11-08']);
  const [first] = evaluateWeeks(h, c, h.startDate, '2026-11-09', '2026-11-09', 1);
  assert.equal(first!.required, 2);
  assert.equal(first!.status, 'met');
});

test('todayState: weekly habits stay on the list until the target is reached', () => {
  const h = habit({
    type: 'weekly_target',
    startDate: '2026-11-02',
    schedules: [{ frequency: 'weekly', daysMask: 127, timesPerWeek: 2, effectiveFrom: '2026-11-02' }],
  });
  const c = idx(['2026-11-23']);
  assert.equal(todayState(h, c, '2026-11-24', 1).scheduledToday, true);
  c.set('2026-11-24', done('2026-11-24'));
  assert.equal(todayState(h, c, '2026-11-24', 1).scheduledToday, true); // done today → still shown, as done
  assert.equal(todayState(h, c, '2026-11-25', 1).scheduledToday, false); // target met → hidden
});

test('missesBefore powers "The Comeback"', () => {
  const h = habit();
  const c = idx(['2026-11-01', '2026-11-02']);
  // 3rd, 4th, 5th missed; completing on the 6th is a comeback after 3 misses.
  assert.equal(missesBefore(h, c, '2026-11-06', 1), 3);
  assert.equal(missesBefore(h, c, '2026-11-03', 1), 0);
});

test('daily habits not started yet have no occurrences', () => {
  const h = habit({ startDate: addDays('2026-11-28', 1) });
  assert.deepEqual(computeStreak(h, new Map(), '2026-11-28', 1), { current: 0, longest: 0, unit: 'day' });
});
