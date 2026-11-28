/**
 * Experience, levels, achievements, milestones and weekly challenges.
 *
 * Design principles (healthy motivation, not compulsion):
 *  - XP only ever rewards positive actions; nothing is ever taken away for a break.
 *  - Undoing a completion removes exactly the XP that completion granted (no farming).
 *  - Every reward is keyed by a SourceKey with a UNIQUE constraint → never awarded twice.
 *  - Streak celebrations are optional (user preference) and milestones are sparse.
 */
import { type LocalDate, addDays, dayOfWeek, startOfWeek, toUtcDate } from '../lib/dates.js';

export const XP = {
  completion: 10,
  focusPerFiveMinutes: 1,
  focusMax: 12,
} as const;

/** Total XP required to reach `level` (level 1 starts at 0 XP): 0, 100, 300, 600, 1000, … */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelForXp(xp: number): { level: number; currentLevelXp: number; nextLevelXp: number; progress: number } {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level += 1;
  const currentLevelXp = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  return { level, currentLevelXp, nextLevelXp, progress: (xp - currentLevelXp) / (nextLevelXp - currentLevelXp) };
}

export function focusXp(actualSeconds: number): number {
  return Math.min(XP.focusMax, Math.floor(actualSeconds / 300) * XP.focusPerFiveMinutes);
}

export const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365] as const;

export function isStreakMilestone(n: number): boolean {
  return (STREAK_MILESTONES as readonly number[]).includes(n);
}

export interface AchievementStats {
  totalMet: number;
  bestCurrentStreak: number;
  distinctCategoriesCompleted: number;
  comeback: boolean;
  journalEntries: number;
  moodDays: number;
  focusSessionsCompleted: number;
  goalsCompleted: number;
}

const RULES: Record<string, (s: AchievementStats) => boolean> = {
  first_step: (s) => s.totalMet >= 1,
  foundation: (s) => s.bestCurrentStreak >= 7,
  unbreakable: (s) => s.bestCurrentStreak >= 30,
  renaissance: (s) => s.distinctCategoriesCompleted >= 5,
  comeback: (s) => s.comeback,
  century: (s) => s.totalMet >= 100,
  reflective: (s) => s.journalEntries >= 7,
  self_aware: (s) => s.moodDays >= 7,
  deep_focus: (s) => s.focusSessionsCompleted >= 10,
  goal_getter: (s) => s.goalsCompleted >= 1,
};

export const ACHIEVEMENT_IDS = Object.keys(RULES);

/** Achievement ids whose conditions are satisfied by the given stats. */
export function satisfiedAchievements(stats: AchievementStats): string[] {
  return ACHIEVEMENT_IDS.filter((id) => RULES[id]!(stats));
}

/** Progress (0..1) toward each achievement, for the achievements page. */
export function achievementProgress(stats: AchievementStats): Record<string, number> {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  return {
    first_step: clamp(stats.totalMet / 1),
    foundation: clamp(stats.bestCurrentStreak / 7),
    unbreakable: clamp(stats.bestCurrentStreak / 30),
    renaissance: clamp(stats.distinctCategoriesCompleted / 5),
    comeback: stats.comeback ? 1 : 0,
    century: clamp(stats.totalMet / 100),
    reflective: clamp(stats.journalEntries / 7),
    self_aware: clamp(stats.moodDays / 7),
    deep_focus: clamp(stats.focusSessionsCompleted / 10),
    goal_getter: clamp(stats.goalsCompleted / 1),
  };
}

export type ChallengeCode = 'consistency' | 'mood' | 'focus' | 'reflect' | 'variety';

export interface ChallengeTemplate {
  code: ChallengeCode;
  title: string;
  target: number;
  xpReward: number;
}

/**
 * Three gentle challenges per week. "Consistency" is sized to ~70% of the user's own
 * scheduled load, so it never demands more than they planned. The other two rotate.
 */
export function generateWeeklyChallenges(weekStart: LocalDate, scheduledThisWeek: number, categoriesInUse: number): ChallengeTemplate[] {
  const consistencyTarget = Math.max(3, Math.min(40, Math.round(scheduledThisWeek * 0.7)));
  const rotating: ChallengeTemplate[] = [
    { code: 'mood', title: 'Check in with your mood on 4 days', target: 4, xpReward: 40 },
    { code: 'focus', title: 'Complete 3 focus sessions', target: 3, xpReward: 40 },
    { code: 'reflect', title: 'Write 2 daily reflections', target: 2, xpReward: 40 },
  ];
  if (categoriesInUse >= 2) {
    rotating.push({ code: 'variety', title: `Complete habits in ${Math.min(3, categoriesInUse)} categories`, target: Math.min(3, categoriesInUse), xpReward: 40 });
  }
  const weekIndex = Math.floor(toUtcDate(weekStart).getTime() / (7 * 86_400_000));
  const a = rotating[weekIndex % rotating.length]!;
  const b = rotating[(weekIndex + 1) % rotating.length]!;
  return [
    { code: 'consistency', title: `Complete ${consistencyTarget} scheduled habits`, target: consistencyTarget, xpReward: 60 },
    a,
    b,
  ];
}

export function currentWeekStart(today: LocalDate, weekStartsOn: 0 | 1): LocalDate {
  return startOfWeek(today, weekStartsOn);
}

export function weekDates(weekStart: LocalDate): LocalDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function isWeekend(d: LocalDate): boolean {
  const dow = dayOfWeek(d);
  return dow === 0 || dow === 6;
}
