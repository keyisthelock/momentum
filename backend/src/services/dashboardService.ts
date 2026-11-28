import { levelForXp } from '../domain/gamification.js';
import { completionRate, computeStreak, evaluateDays, isScheduledDay, isWeekly, todayState } from '../domain/habits.js';
import { addDays, endOfMonth, startOfMonth, zonedParts } from '../lib/dates.js';
import { achievementsRepo } from '../repositories/gamification.js';
import { notificationsRepo } from '../repositories/notifications.js';
import { journalRepo, moodRepo } from '../repositories/wellbeing.js';
import { dailyBuckets } from './analyticsService.js';
import { type Ctx, loadHabitData, userScope } from './context.js';
import { challengeProgress } from './gamificationService.js';
import { decorate } from './habitService.js';

/**
 * Deterministic, situation-aware encouragement. Each message is chosen from the user's
 * actual state today — no generic praise when nothing has happened yet.
 */
function motivation(p: { scheduled: number; done: number; bestStreak: number; weekRate: number | null; hasHabits: boolean; returning: boolean }) {
  if (!p.hasHabits) return 'Start with one small habit. Momentum begins with a single step.';
  if (p.scheduled === 0) return 'Nothing is scheduled today. Rest counts too — enjoy the space.';
  if (p.done >= p.scheduled) return 'Everything for today is done. Well earned — see you tomorrow.';
  if (p.returning) return 'Welcome back. One habit today is all it takes to rebuild momentum.';
  if (p.done === 0) return p.bestStreak >= 3 ? `Your ${p.bestStreak}-day streak is waiting for today’s first check-in.` : 'A fresh day. Pick the easiest habit and begin there.';
  if (p.weekRate !== null && p.weekRate >= 0.8) return `You’re ${p.done} of ${p.scheduled} today and on a strong week. Keep the rhythm.`;
  return `${p.done} of ${p.scheduled} done. Small, consistent steps add up.`;
}

export const dashboardService = {
  async get(ctx: Ctx, userId: string) {
    const scope = await userScope(ctx, userId);
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today);
    const live = data.bundles.filter((b) => b.row.Status !== 'archived');
    const habits = live.map((b) => decorate(b, scope, data.completions.get(b.row.Id)!));
    const todayList = habits.filter((h) => h.status === 'active' && h.today.scheduledToday);
    const doneToday = todayList.filter((h) => h.today.done).length;

    const last7 = dailyBuckets(data, scope, addDays(scope.today, -6), scope.today, undefined, true);
    const decided7 = last7.reduce((a, b) => ({ s: a.s + b.scheduled, m: a.m + b.met }), { s: 0, m: 0 });
    const trend = dailyBuckets(data, scope, addDays(scope.today, -13), scope.today, undefined, true).map((b) => ({
      date: b.date,
      met: b.met,
      scheduled: b.scheduled,
      rate: b.scheduled ? b.met / b.scheduled : null,
    }));
    const monthFrom = startOfMonth(scope.today);
    const month = dailyBuckets(data, scope, monthFrom, endOfMonth(scope.today) < scope.today ? endOfMonth(scope.today) : scope.today, undefined, true);

    let bestCurrent = 0;
    let longest = 0;
    let returning = false;
    for (const b of live) {
      const comps = data.completions.get(b.row.Id)!;
      const s = computeStreak(b.def, comps, scope.today, scope.weekStartsOn);
      bestCurrent = Math.max(bestCurrent, s.current);
      longest = Math.max(longest, s.longest);
      if (!isWeekly(b.def) && b.row.Status === 'active') {
        const recent = evaluateDays(b.def, comps, addDays(scope.today, -7), addDays(scope.today, -1), scope.today);
        const r = completionRate(recent.map((d) => d.status));
        if (r.missed >= 3 && r.met === 0) returning = true;
      }
    }
    const totalCompleted = (await ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM HabitCompletions WHERE UserId = @userId AND Status = 'done'", { userId }))?.n ?? 0;

    // Upcoming reminders later today for habits that are still open.
    const nowLocal = zonedParts(ctx.now(), scope.user.timeZone).time;
    const reminders = live
      .filter((b) => b.row.Status === 'active')
      .flatMap((b) => {
        const st = todayState(b.def, data.completions.get(b.row.Id)!, scope.today, scope.weekStartsOn);
        if (!st.scheduledToday || st.done) return [];
        return b.reminders.filter((r) => r.IsEnabled === 1 && r.LocalTime >= nowLocal).map((r) => ({ habitId: b.row.Id, name: b.row.Name, icon: b.row.Icon, color: b.row.Color, time: r.LocalTime }));
      })
      .sort((a, b) => (a.time < b.time ? -1 : 1))
      .slice(0, 5);

    const catalogue = new Map((await achievementsRepo.catalogue(ctx.db)).map((a) => [a.Id, a]));
    const recentAchievements = (await achievementsRepo.earned(ctx.db, userId)).slice(0, 3).map((e) => {
      const a = catalogue.get(e.AchievementId)!;
      return { id: a.Id, name: a.Name, description: a.Description, icon: a.Icon, tier: a.Tier, earnedAt: e.EarnedAt };
    });
    const lvl = levelForXp(scope.user.totalXp);
    const mood = await moodRepo.get(ctx.db, userId, scope.today);
    const reflection = await journalRepo.reflectionFor(ctx.db, userId, scope.today);
    const unread = (await notificationsRepo.list(ctx.db, userId, { unreadOnly: true, limit: 1, offset: 0 })).unread;

    return {
      today: scope.today,
      timeZone: scope.user.timeZone,
      displayName: scope.user.displayName,
      isDemo: scope.user.isDemo,
      habits: todayList,
      otherHabits: habits.filter((h) => !todayList.includes(h)).map((h) => ({ id: h.id, name: h.name, icon: h.icon, color: h.color, status: h.status, schedule: h.schedule })),
      stats: {
        scheduledToday: todayList.length,
        completedToday: doneToday,
        todayRate: todayList.length ? doneToday / todayList.length : null,
        weekRate: decided7.s ? decided7.m / decided7.s : null,
        bestCurrentStreak: bestCurrent,
        longestStreak: longest,
        totalCompleted,
        activeHabits: live.filter((b) => b.row.Status === 'active').length,
      },
      trend,
      month: month.map((b) => ({ date: b.date, met: b.met, scheduled: b.scheduled })),
      reminders,
      recentAchievements,
      level: { level: lvl.level, totalXp: scope.user.totalXp, progress: lvl.progress, nextLevelXp: lvl.nextLevelXp, currentLevelXp: lvl.currentLevelXp },
      challenges: await challengeProgress(ctx.db, scope, data),
      checkins: { mood: mood ? { mood: mood.Mood, energy: mood.Energy, note: mood.Note } : null, reflectionWritten: !!reflection },
      unreadNotifications: unread,
      message: motivation({
        scheduled: todayList.length,
        done: doneToday,
        bestStreak: bestCurrent,
        weekRate: decided7.s ? decided7.m / decided7.s : null,
        hasHabits: live.length > 0,
        returning,
      }),
      preferences: { showStreaks: scope.prefs.showStreaks, celebrationsEnabled: scope.prefs.celebrationsEnabled },
      scheduledTomorrow: live.filter((b) => b.row.Status === 'active' && !isWeekly(b.def) && isScheduledDay(b.def, addDays(scope.today, 1))).length,
    };
  },
};
