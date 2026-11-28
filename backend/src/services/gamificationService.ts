/**
 * Applies the gamification rules after user actions. Everything here is idempotent:
 * achievements, XP grants, challenge rewards and notifications are all protected by
 * UNIQUE constraints, so retries or concurrent requests can never double-reward.
 */
import type { Db } from '../db/index.js';
import {
  type AchievementStats,
  achievementProgress,
  currentWeekStart,
  generateWeeklyChallenges,
  isStreakMilestone,
  levelForXp,
  satisfiedAchievements,
  weekDates,
} from '../domain/gamification.js';
import { computeStreak, evaluateWeeks, isScheduledDay, isWeekly, meetsTarget, missesBefore } from '../domain/habits.js';
import { type LocalDate, addDays } from '../lib/dates.js';
import { achievementsRepo, challengesRepo, xpRepo } from '../repositories/gamification.js';
import { notificationsRepo } from '../repositories/notifications.js';
import { usersRepo } from '../repositories/users.js';
import { focusRepo, goalsRepo, journalRepo, moodRepo } from '../repositories/wellbeing.js';
import { type HabitData, loadHabitData, earliestStart, type UserScope } from './context.js';

export interface RewardOutcome {
  xpGained: number;
  totalXp: number;
  level: number;
  leveledUp: boolean;
  newAchievements: { id: string; name: string; description: string; icon: string; tier: string; xpReward: number }[];
  milestone: { habitId: string; streak: number; unit: 'day' | 'week' } | null;
  completedChallenges: { code: string; title: string; xpReward: number }[];
}

async function metCompletionStats(db: Db, userId: string) {
  // Analytical query: occurrences that met their target, and distinct categories reached.
  const row = await db.get<{ Met: number; Categories: number }>(
    `SELECT COUNT(*) AS Met, COUNT(DISTINCT h.CategoryId) AS Categories
       FROM HabitCompletions hc JOIN Habits h ON h.Id = hc.HabitId
      WHERE hc.UserId = @userId AND hc.Status = 'done'
        AND ((h.HabitType IN ('numeric', 'duration') AND hc.Value >= h.TargetValue)
          OR (h.HabitType NOT IN ('numeric', 'duration') AND hc.Value > 0))`,
    { userId },
  );
  return { met: row?.Met ?? 0, categories: row?.Categories ?? 0 };
}

export async function computeAchievementStats(db: Db, scope: UserScope, data?: HabitData, comebackHint = false): Promise<AchievementStats> {
  const userId = scope.user.id;
  const d = data ?? (await loadHabitData(db, userId, '1900-01-01', scope.today));
  let best = 0;
  for (const b of d.bundles) {
    if (b.row.Status === 'archived') continue;
    best = Math.max(best, computeStreak(b.def, d.completions.get(b.row.Id)!, scope.today, scope.weekStartsOn).current);
  }
  const { met, categories } = await metCompletionStats(db, userId);
  return {
    totalMet: met,
    bestCurrentStreak: best,
    distinctCategoriesCompleted: categories,
    comeback: comebackHint,
    journalEntries: await journalRepo.count(db, userId),
    moodDays: await moodRepo.countDays(db, userId),
    focusSessionsCompleted: await focusRepo.countCompleted(db, userId),
    goalsCompleted: await goalsRepo.countCompleted(db, userId),
  };
}

/** Creates this week's challenges for the user if they do not exist yet. */
export async function ensureWeeklyChallenges(db: Db, scope: UserScope, data: HabitData) {
  const weekStart = currentWeekStart(scope.today, scope.weekStartsOn);
  const existing = await challengesRepo.forWeek(db, scope.user.id, weekStart);
  if (existing.length > 0) return existing;
  let scheduled = 0;
  const categories = new Set<string>();
  for (const b of data.bundles) {
    if (b.row.Status !== 'active') continue;
    if (b.row.CategoryId) categories.add(b.row.CategoryId);
    if (isWeekly(b.def, scope.today)) scheduled += b.def.schedules.at(-1)?.timesPerWeek ?? 1;
    else scheduled += weekDates(weekStart).filter((d) => isScheduledDay(b.def, d)).length;
  }
  for (const t of generateWeeklyChallenges(weekStart, scheduled, categories.size)) {
    await challengesRepo.insertIfMissing(db, scope.user.id, weekStart, t);
  }
  return challengesRepo.forWeek(db, scope.user.id, weekStart);
}

export async function challengeProgress(db: Db, scope: UserScope, data: HabitData) {
  const userId = scope.user.id;
  const weekStart = currentWeekStart(scope.today, scope.weekStartsOn);
  const weekEnd = addDays(weekStart, 6);
  const challenges = await ensureWeeklyChallenges(db, scope, data);
  let metThisWeek = 0;
  const categoriesThisWeek = new Set<string>();
  for (const b of data.bundles) {
    const comps = data.completions.get(b.row.Id)!;
    for (const d of weekDates(weekStart)) {
      if (d > scope.today) break;
      if (meetsTarget(b.def, comps.get(d))) {
        metThisWeek += 1;
        if (b.row.CategoryId) categoriesThisWeek.add(b.row.CategoryId);
      }
    }
  }
  const moods = (await moodRepo.list(db, userId, weekStart, weekEnd)).length;
  const focus = (await focusRepo.listRange(db, userId, weekStart, weekEnd)).filter((f) => f.Status === 'completed').length;
  const reflections = (await journalRepo.list(db, userId, { kind: 'reflection', limit: 50, offset: 0 })).items.filter((j) => j.LocalDate >= weekStart && j.LocalDate <= weekEnd).length;
  const progressFor: Record<string, number> = {
    consistency: metThisWeek,
    mood: moods,
    focus,
    reflect: reflections,
    variety: categoriesThisWeek.size,
  };
  return challenges.map((c) => ({
    id: c.Id,
    code: c.Code,
    title: c.Title,
    target: c.Target,
    progress: Math.min(c.Target, progressFor[c.Code] ?? 0),
    xpReward: c.XpReward,
    completed: c.CompletedAt !== null,
    weekStart: c.WeekStart,
  }));
}

/**
 * Re-evaluates achievements, challenges and level after any rewardable action.
 * Must be called inside the same transaction as the action itself.
 */
export async function applyRewards(
  tx: Db,
  scope: UserScope,
  opts: { xpBefore: number; habitId?: string; date?: LocalDate; justMet?: boolean } = { xpBefore: 0 },
): Promise<RewardOutcome> {
  const userId = scope.user.id;
  const data = await loadHabitData(tx, userId, '1900-01-01', scope.today);

  // "The Comeback": completing a habit after 2+ consecutive missed occurrences.
  let comeback = false;
  let milestone: RewardOutcome['milestone'] = null;
  if (opts.habitId && opts.date && opts.justMet) {
    const b = data.bundles.find((x) => x.row.Id === opts.habitId);
    if (b) {
      const comps = data.completions.get(b.row.Id)!;
      comeback = missesBefore(b.def, comps, opts.date, scope.weekStartsOn) >= 2;
      const streak = computeStreak(b.def, comps, scope.today, scope.weekStartsOn);
      const weekly = isWeekly(b.def, opts.date);
      const weeklyDone = weekly
        ? evaluateWeeks(b.def, comps, opts.date, opts.date, scope.today, scope.weekStartsOn)[0]?.status === 'met'
        : true;
      if (weeklyDone && isStreakMilestone(streak.current)) {
        const created = await notificationsRepo.create(tx, userId, {
          type: 'milestone',
          title: `${streak.current}-${streak.unit} streak: ${b.row.Name}`,
          body: `You've kept ${b.row.Name} going for ${streak.current} scheduled ${streak.unit}s in a row.`,
          link: `/habits/${b.row.Id}`,
          dedupeKey: `milestone:${b.row.Id}:${streak.current}:${weekly ? currentWeekStart(opts.date, scope.weekStartsOn) : opts.date}`,
        });
        if (created) milestone = { habitId: b.row.Id, streak: streak.current, unit: streak.unit };
      }
    }
  }

  // Achievements.
  const stats = await computeAchievementStats(tx, scope, data, comeback);
  const catalogue = new Map((await achievementsRepo.catalogue(tx)).map((a) => [a.Id, a]));
  const newAchievements: RewardOutcome['newAchievements'] = [];
  for (const id of satisfiedAchievements(stats)) {
    const a = catalogue.get(id);
    if (!a) continue;
    if (await achievementsRepo.award(tx, userId, id)) {
      await xpRepo.grant(tx, userId, a.XpReward, 'achievement', `achievement:${id}`);
      await notificationsRepo.create(tx, userId, {
        type: 'achievement',
        title: `Achievement unlocked: ${a.Name}`,
        body: a.Description,
        link: '/achievements',
        dedupeKey: `achievement:${id}`,
      });
      newAchievements.push({ id, name: a.Name, description: a.Description, icon: a.Icon, tier: a.Tier, xpReward: a.XpReward });
    }
  }

  // Weekly challenges.
  const completedChallenges: RewardOutcome['completedChallenges'] = [];
  for (const c of await challengeProgress(tx, scope, data)) {
    if (!c.completed && c.progress >= c.target && (await challengesRepo.markCompleted(tx, userId, c.id))) {
      await xpRepo.grant(tx, userId, c.xpReward, 'challenge', `challenge:${c.id}`);
      await notificationsRepo.create(tx, userId, {
        type: 'challenge',
        title: 'Weekly challenge complete',
        body: c.title,
        link: '/achievements',
        dedupeKey: `challenge:${c.id}`,
      });
      completedChallenges.push({ code: c.code, title: c.title, xpReward: c.xpReward });
    }
  }

  // Level.
  const totalXp = (await usersRepo.findById(tx, userId))?.TotalXp ?? 0;
  const before = levelForXp(opts.xpBefore).level;
  const after = levelForXp(totalXp).level;
  if (after > before) {
    await notificationsRepo.create(tx, userId, {
      type: 'level',
      title: `You reached level ${after}`,
      body: 'Steady progress adds up. Keep going at a pace that feels good.',
      link: '/achievements',
      dedupeKey: `level:${after}`,
    });
  }
  return {
    xpGained: totalXp - opts.xpBefore,
    totalXp,
    level: after,
    leveledUp: after > before,
    newAchievements,
    milestone,
    completedChallenges,
  };
}

export async function gamificationSummary(db: Db, scope: UserScope) {
  const userId = scope.user.id;
  const data = await loadHabitData(db, userId, earliestStart([], '1900-01-01'), scope.today);
  const stats = await computeAchievementStats(db, scope, data);
  const progress = achievementProgress(stats);
  const earned = new Map((await achievementsRepo.earned(db, userId)).map((e) => [e.AchievementId, e.EarnedAt]));
  const catalogue = await achievementsRepo.catalogue(db);
  const totalXp = (await usersRepo.findById(db, userId))?.TotalXp ?? 0;
  const level = levelForXp(totalXp);

  // Personal records: longest streak per habit.
  const records = data.bundles
    .map((b) => {
      const s = computeStreak(b.def, data.completions.get(b.row.Id)!, scope.today, scope.weekStartsOn);
      return { habitId: b.row.Id, name: b.row.Name, color: b.row.Color, icon: b.row.Icon, longest: s.longest, current: s.current, unit: s.unit };
    })
    .filter((r) => r.longest > 0)
    .sort((a, b) => b.longest - a.longest);

  return {
    totalXp,
    level: level.level,
    currentLevelXp: level.currentLevelXp,
    nextLevelXp: level.nextLevelXp,
    levelProgress: level.progress,
    achievements: catalogue.map((a) => ({
      id: a.Id,
      name: a.Name,
      description: a.Description,
      icon: a.Icon,
      tier: a.Tier,
      xpReward: a.XpReward,
      earnedAt: earned.get(a.Id) ?? null,
      progress: earned.has(a.Id) ? 1 : (progress[a.Id] ?? 0),
    })),
    challenges: await challengeProgress(db, scope, data),
    personalRecords: records.slice(0, 10),
    xpByReason: (await xpRepo.byReason(db, userId)).map((r) => ({ reason: r.Reason, total: Number(r.Total) })),
    recentXp: (await xpRepo.recent(db, userId, 10)).map((r) => ({ amount: r.Amount, reason: r.Reason, createdAt: r.CreatedAt })),
    stats,
  };
}
