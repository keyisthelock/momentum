import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  dayOfWeek,
  daysToMask,
  eachDay,
  endOfMonth,
  isValidLocalDate,
  isValidTimeZone,
  maskToDays,
  startOfWeek,
  todayIn,
  zonedParts,
} from '../../backend/src/lib/dates.js';

test('todayIn resolves the local calendar date per time zone', () => {
  // 2026-03-01 20:30 UTC
  const instant = new Date(Date.UTC(2026, 2, 1, 20, 30));
  assert.equal(todayIn('UTC', instant), '2026-03-01');
  assert.equal(todayIn('Asia/Kolkata', instant), '2026-03-02'); // UTC+5:30 → 02:00 next day
  assert.equal(todayIn('America/Los_Angeles', instant), '2026-03-01'); // 12:30
  assert.equal(todayIn('Pacific/Kiritimati', instant), '2026-03-02'); // UTC+14
  assert.equal(todayIn('Pacific/Pago_Pago', instant), '2026-03-01'); // UTC-11
});

test('zonedParts reports local wall-clock time, including half-hour offsets', () => {
  const instant = new Date(Date.UTC(2026, 0, 15, 3, 0));
  assert.deepEqual(
    { ...zonedParts(instant, 'Asia/Kolkata') },
    { date: '2026-01-15', time: '08:30', hour: 8, minute: 30 },
  );
  assert.equal(zonedParts(instant, 'Asia/Kathmandu').time, '08:45');
});

test('date arithmetic is stable across daylight-saving transitions', () => {
  // US DST starts 2026-03-08; EU DST starts 2026-03-29.
  assert.equal(addDays('2026-03-07', 1), '2026-03-08');
  assert.equal(addDays('2026-03-08', 1), '2026-03-09');
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(eachDay('2026-03-06', '2026-03-10').length, 5);
  // Local "today" just after midnight on the DST day in New York.
  assert.equal(todayIn('America/New_York', new Date('2026-03-08T05:30:00Z')), '2026-03-08');
  assert.equal(todayIn('America/New_York', new Date('2026-03-08T04:30:00Z')), '2026-03-07');
});

test('week, month and validation helpers', () => {
  assert.equal(dayOfWeek('2026-11-28'), 6); // Saturday
  assert.equal(startOfWeek('2026-11-28', 1), '2026-11-23'); // Monday
  assert.equal(startOfWeek('2026-11-28', 0), '2026-11-22'); // Sunday
  assert.equal(startOfWeek('2026-11-23', 1), '2026-11-23');
  assert.equal(endOfMonth('2028-02-10'), '2028-02-29'); // leap year
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.ok(isValidLocalDate('2028-02-29'));
  assert.ok(!isValidLocalDate('2027-02-29'));
  assert.ok(!isValidLocalDate('2026-13-01'));
  assert.ok(isValidTimeZone('Asia/Calcutta'));
  assert.ok(!isValidTimeZone('Mars/Olympus'));
  assert.deepEqual(maskToDays(daysToMask([1, 3, 5])), [1, 3, 5]);
});
