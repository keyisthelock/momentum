/**
 * Reminder processing. Runs every few minutes — from an Azure Functions timer trigger in
 * the cloud, or from an in-process interval during local development. Each reminder fires
 * at most once per local day, in the user's own time zone, and only if the habit is
 * scheduled today and not yet done. Notification inserts are idempotent (DedupeKey).
 */
import { todayState } from '../domain/habits.js';
import { zonedParts } from '../lib/dates.js';
import { completionsRepo, habitsRepo, toCompletionRecord } from '../repositories/habits.js';
import { notificationsRepo } from '../repositories/notifications.js';
import { sessionsRepo } from '../repositories/users.js';
import type { Ctx } from './context.js';

/** Reminders are delivered if the job runs within this many minutes after the set time. */
const DELIVERY_WINDOW_MINUTES = 90;

function minutesOf(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
}

export async function processReminders(ctx: Ctx, now: Date = ctx.now()) {
  const due = await ctx.db.all<{ Id: string; HabitId: string; UserId: string; LocalTime: string; LastSentLocalDate: string | null; TimeZone: string; WeekStartsOn: number; HabitName: string }>(
    `SELECT r.Id, r.HabitId, r.UserId, r.LocalTime, r.LastSentLocalDate, u.TimeZone, p.WeekStartsOn, h.Name AS HabitName
       FROM HabitReminders r
       JOIN Users u ON u.Id = r.UserId
       JOIN UserPreferences p ON p.UserId = r.UserId
       JOIN Habits h ON h.Id = r.HabitId AND h.UserId = r.UserId
      WHERE r.IsEnabled = 1 AND h.Status = 'active' AND p.ReminderNotifications = 1`,
  );
  let sent = 0;
  let checked = 0;
  for (const r of due) {
    const local = zonedParts(now, r.TimeZone);
    if (r.LastSentLocalDate === local.date) continue;
    const delta = local.hour * 60 + local.minute - minutesOf(r.LocalTime);
    if (delta < 0 || delta > DELIVERY_WINDOW_MINUTES) continue;
    checked += 1;
    const [bundle] = await habitsRepo.loadBundles(ctx.db, r.UserId, { habitId: r.HabitId });
    if (!bundle) continue;
    const comps = new Map(
      (await completionsRepo.listForHabit(ctx.db, r.UserId, r.HabitId, addWeekBack(local.date), local.date)).map((c) => [c.LocalDate, toCompletionRecord(c)]),
    );
    const state = todayState(bundle.def, comps, local.date, r.WeekStartsOn === 0 ? 0 : 1);
    if (state.scheduledToday && !state.done && !state.skipped) {
      const created = await notificationsRepo.create(ctx.db, r.UserId, {
        type: 'reminder',
        title: `Time for ${r.HabitName}`,
        body: state.weekly ? `${state.weekly.count} of ${state.weekly.required} this week so far.` : 'A small step now keeps your momentum going.',
        link: '/dashboard',
        dedupeKey: `reminder:${r.Id}:${local.date}`,
      });
      if (created) sent += 1;
    }
    await ctx.db.run('UPDATE HabitReminders SET LastSentLocalDate = @date WHERE Id = @id', { id: r.Id, date: local.date });
  }
  const expiredSessions = await sessionsRepo.deleteExpired(ctx.db);
  return { reminders: due.length, checked, sent, expiredSessions, ranAt: now.toISOString() };
}

/** Completions for the current week are enough to evaluate weekly targets. */
function addWeekBack(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7);
  return d.toISOString().slice(0, 10);
}
