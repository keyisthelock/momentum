import { XP } from '../domain/gamification.js';
import { indexCompletions, meetsTarget } from '../domain/habits.js';
import { type LocalDate, addDays } from '../lib/dates.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { UniqueViolationError } from '../db/index.js';
import { xpRepo } from '../repositories/gamification.js';
import { completionsRepo, habitsRepo, toCompletionRecord } from '../repositories/habits.js';
import { usersRepo } from '../repositories/users.js';
import { type Ctx, loadHabitData, userScope } from './context.js';
import { applyRewards, type RewardOutcome } from './gamificationService.js';
import { decorate } from './habitService.js';

export interface LogCompletionInput {
  date?: LocalDate;
  /** 'set' replaces the day's value; 'increment' adds to it (e.g. +1 glass of water). */
  mode?: 'set' | 'increment';
  value?: number;
  status?: 'done' | 'skipped';
  note?: string | null;
}

const MAX_BACKFILL_DAYS = 365;

export const completionService = {
  /**
   * Records (or updates) a habit's completion for one local day, atomically with its
   * XP, achievements, milestones and challenges. The (HabitId, LocalDate) UNIQUE
   * constraint guarantees a single record per day even under concurrent requests.
   */
  async log(ctx: Ctx, userId: string, habitId: string, input: LogCompletionInput) {
    const scope = await userScope(ctx, userId);
    const date = input.date ?? scope.today;
    if (date > scope.today) throw badRequest('You can’t log a habit for a future date.');
    if (date < addDays(scope.today, -MAX_BACKFILL_DAYS)) throw badRequest('That date is too far in the past.');

    const attempt = async () =>
      ctx.db.transaction(async (tx) => {
        const habit = await habitsRepo.getRow(tx, userId, habitId);
        if (!habit) throw notFound('Habit');
        if (habit.Status === 'archived') throw conflict('Unarchive this habit before logging it.');
        if (date < habit.StartDate) throw badRequest('That date is before this habit started.');

        const xpBefore = (await usersRepo.findById(tx, userId))!.TotalXp;
        const prevRow = await completionsRepo.get(tx, userId, habitId, date);
        const prev = prevRow ? toCompletionRecord(prevRow) : undefined;
        const def = { type: habit.HabitType, targetValue: Number(habit.TargetValue) };
        const wasMet = meetsTarget(def, prev);

        const status = input.status ?? 'done';
        let value: number;
        if (status === 'skipped') value = 0;
        else if (habit.HabitType === 'numeric' || habit.HabitType === 'duration') {
          const v = input.value ?? 1;
          // Negative values are only meaningful as a decrement ("−1 glass").
          if ((input.mode !== 'increment' && v < 0) || Math.abs(v) > 100000) throw badRequest('Value is out of range.');
          value = input.mode === 'increment' ? Math.max(0, (prev?.status === 'done' ? prev.value : 0) + v) : v;
        } else value = input.value === 0 ? 0 : 1;
        value = Math.round(value * 100) / 100;

        const note = input.note === undefined ? (prevRow?.Note ?? null) : input.note;
        if (status === 'done' && value === 0 && !note) {
          if (prevRow) await completionsRepo.delete(tx, userId, habitId, date);
        } else if (prevRow) {
          await completionsRepo.update(tx, userId, habitId, date, { value, status, note });
        } else {
          await completionsRepo.insert(tx, { habitId, userId, localDate: date, value, status, note });
        }

        const nowMet = meetsTarget(def, { localDate: date, value, status });
        const sourceKey = `completion:${habitId}:${date}`;
        if (!wasMet && nowMet) await xpRepo.grant(tx, userId, XP.completion, 'completion', sourceKey);
        if (wasMet && !nowMet) await xpRepo.revoke(tx, userId, sourceKey);

        const rewards: RewardOutcome = await applyRewards(tx, scope, { xpBefore, habitId, date, justMet: !wasMet && nowMet });
        return rewards;
      });

    let rewards: RewardOutcome;
    try {
      rewards = await attempt();
    } catch (e) {
      // Two concurrent first-logs for the same day: one wins the UNIQUE constraint,
      // the other retries once as an update.
      if (!(e instanceof UniqueViolationError)) throw e;
      rewards = await attempt();
    }
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today, { habitId });
    const b = data.bundles[0]!;
    return {
      habit: decorate(b, scope, data.completions.get(b.row.Id) ?? indexCompletions([])),
      rewards,
      celebrate: scope.prefs.celebrationsEnabled,
    };
  },

  async remove(ctx: Ctx, userId: string, habitId: string, date: LocalDate) {
    const scope = await userScope(ctx, userId);
    const rewards = await ctx.db.transaction(async (tx) => {
      const habit = await habitsRepo.getRow(tx, userId, habitId);
      if (!habit) throw notFound('Habit');
      const xpBefore = (await usersRepo.findById(tx, userId))!.TotalXp;
      const removed = await completionsRepo.delete(tx, userId, habitId, date);
      if (!removed) throw notFound('Completion');
      await xpRepo.revoke(tx, userId, `completion:${habitId}:${date}`);
      return applyRewards(tx, scope, { xpBefore });
    });
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today, { habitId });
    const b = data.bundles[0]!;
    return { habit: decorate(b, scope, data.completions.get(b.row.Id)!), rewards, celebrate: false };
  },
};
