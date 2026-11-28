import { focusXp } from '../domain/gamification.js';
import { type LocalDate, addDays } from '../lib/dates.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { UniqueViolationError } from '../db/index.js';
import { xpRepo } from '../repositories/gamification.js';
import { completionsRepo, habitsRepo } from '../repositories/habits.js';
import { usersRepo } from '../repositories/users.js';
import { focusRepo, type FocusRow, goalsRepo, type GoalRow, journalRepo, type JournalRow, type MilestoneRow, moodRepo, type MoodRow } from '../repositories/wellbeing.js';
import { type Ctx, userScope } from './context.js';
import { applyRewards } from './gamificationService.js';

const toJournal = (r: JournalRow) => ({ id: r.Id, date: r.LocalDate, kind: r.Kind, title: r.Title, body: r.Body, prompt: r.Prompt, createdAt: r.CreatedAt, updatedAt: r.UpdatedAt });
const toMood = (r: MoodRow) => ({ date: r.LocalDate, mood: r.Mood, energy: r.Energy, note: r.Note, updatedAt: r.UpdatedAt });
const toFocus = (r: FocusRow) => ({ id: r.Id, habitId: r.HabitId, mode: r.Mode, plannedMinutes: r.PlannedMinutes, actualSeconds: r.ActualSeconds, status: r.Status, date: r.LocalDate, startedAt: r.StartedAt, endedAt: r.EndedAt });
const toGoal = (g: GoalRow, ms: MilestoneRow[]) => ({
  id: g.Id,
  habitId: g.HabitId,
  title: g.Title,
  description: g.Description,
  targetDate: g.TargetDate,
  status: g.Status,
  completedAt: g.CompletedAt,
  createdAt: g.CreatedAt,
  milestones: ms.map((m) => ({ id: m.Id, title: m.Title, done: m.IsDone === 1, doneAt: m.DoneAt })),
  progress: ms.length ? ms.filter((m) => m.IsDone === 1).length / ms.length : g.Status === 'completed' ? 1 : 0,
});

/** Gratitude/reflection prompts rotate deterministically by date. */
export const REFLECTION_PROMPTS = [
  'What went well today, and why?',
  'What is one thing you would do differently tomorrow?',
  'Which habit felt easiest today? What made it easy?',
  'What gave you energy today? What drained it?',
  'What are you grateful for right now?',
  'What small win are you proud of today?',
  'What would make tomorrow 1% better?',
];
export function promptFor(date: LocalDate): string {
  const n = Number(date.replace(/-/g, '')) % REFLECTION_PROMPTS.length;
  return REFLECTION_PROMPTS[n]!;
}

async function withRewards<T>(ctx: Ctx, userId: string, fn: (tx: import('../db/index.js').Db) => Promise<T>) {
  const scope = await userScope(ctx, userId);
  return ctx.db.transaction(async (tx) => {
    const xpBefore = (await usersRepo.findById(tx, userId))!.TotalXp;
    const result = await fn(tx);
    const rewards = await applyRewards(tx, scope, { xpBefore });
    return { result, rewards };
  });
}

export const journalService = {
  async list(ctx: Ctx, userId: string, opts: { kind?: 'journal' | 'reflection'; q?: string; page: number; pageSize: number }) {
    const { items, total } = await journalRepo.list(ctx.db, userId, { kind: opts.kind, q: opts.q, limit: opts.pageSize, offset: (opts.page - 1) * opts.pageSize });
    return { items: items.map(toJournal), page: opts.page, pageSize: opts.pageSize, total };
  },
  async get(ctx: Ctx, userId: string, id: string) {
    const r = await journalRepo.get(ctx.db, userId, id);
    if (!r) throw notFound('Journal entry');
    return toJournal(r);
  },
  async today(ctx: Ctx, userId: string) {
    const scope = await userScope(ctx, userId);
    const r = await journalRepo.reflectionFor(ctx.db, userId, scope.today);
    return { date: scope.today, prompt: promptFor(scope.today), reflection: r ? toJournal(r) : null };
  },
  async create(ctx: Ctx, userId: string, input: { date?: LocalDate; kind: 'journal' | 'reflection'; title?: string | null; body: string }) {
    const scope = await userScope(ctx, userId);
    const date = input.date ?? scope.today;
    if (date > scope.today) throw badRequest('Entries cannot be dated in the future.');
    try {
      const { result: id, rewards } = await withRewards(ctx, userId, (tx) =>
        journalRepo.create(tx, userId, {
          localDate: date,
          kind: input.kind,
          title: input.title ?? null,
          body: input.body,
          prompt: input.kind === 'reflection' ? promptFor(date) : null,
        }),
      );
      return { entry: await this.get(ctx, userId, id), rewards };
    } catch (e) {
      if (e instanceof UniqueViolationError) throw conflict('You already wrote a reflection for that day — edit it instead.');
      throw e;
    }
  },
  async update(ctx: Ctx, userId: string, id: string, input: { title?: string | null; body?: string }) {
    if (!(await journalRepo.update(ctx.db, userId, id, input))) throw notFound('Journal entry');
    return this.get(ctx, userId, id);
  },
  async remove(ctx: Ctx, userId: string, id: string) {
    if (!(await journalRepo.delete(ctx.db, userId, id))) throw notFound('Journal entry');
  },
};

export const moodService = {
  async list(ctx: Ctx, userId: string, from?: LocalDate, to?: LocalDate) {
    const scope = await userScope(ctx, userId);
    const t = to ?? scope.today;
    return (await moodRepo.list(ctx.db, userId, from ?? addDays(t, -29), t)).map(toMood);
  },
  async put(ctx: Ctx, userId: string, date: LocalDate, input: { mood: number; energy?: number | null; note?: string | null }) {
    const scope = await userScope(ctx, userId);
    if (date > scope.today) throw badRequest('Mood can’t be logged for a future date.');
    const { rewards } = await withRewards(ctx, userId, (tx) => moodRepo.upsert(tx, userId, date, { mood: input.mood, energy: input.energy ?? null, note: input.note ?? null }));
    return { mood: toMood((await moodRepo.get(ctx.db, userId, date))!), rewards };
  },
  async remove(ctx: Ctx, userId: string, date: LocalDate) {
    if (!(await moodRepo.delete(ctx.db, userId, date))) throw notFound('Mood entry');
  },
};

export const focusService = {
  async list(ctx: Ctx, userId: string, page: number, pageSize: number) {
    const { items, total } = await focusRepo.list(ctx.db, userId, pageSize, (page - 1) * pageSize);
    return { items: items.map(toFocus), page, pageSize, total };
  },
  async start(ctx: Ctx, userId: string, input: { habitId?: string | null; mode: 'pomodoro' | 'custom'; plannedMinutes: number }) {
    const scope = await userScope(ctx, userId);
    if (input.habitId && !(await habitsRepo.getRow(ctx.db, userId, input.habitId))) throw notFound('Habit');
    const id = await focusRepo.create(ctx.db, userId, { habitId: input.habitId ?? null, mode: input.mode, plannedMinutes: input.plannedMinutes, localDate: scope.today, startedAt: ctx.now() });
    return toFocus((await focusRepo.get(ctx.db, userId, id))!);
  },
  /**
   * Finishes a session. The client reports elapsed seconds, which the server caps at the
   * wall-clock time since the session started (so XP cannot be inflated). Completed
   * sessions linked to a duration habit add their minutes to that habit for the day.
   */
  async finish(ctx: Ctx, userId: string, id: string, input: { status: 'completed' | 'cancelled'; actualSeconds: number }) {
    const scope = await userScope(ctx, userId);
    const session = await focusRepo.get(ctx.db, userId, id);
    if (!session) throw notFound('Focus session');
    if (session.Status !== 'running') throw conflict('This focus session has already ended.');
    const elapsed = Math.floor((ctx.now().getTime() - new Date(session.StartedAt).getTime()) / 1000) + 5;
    const actual = Math.max(0, Math.min(input.actualSeconds, elapsed, session.PlannedMinutes * 60 + 3600));

    const { rewards } = await withRewards(ctx, userId, async (tx) => {
      await focusRepo.finish(tx, userId, id, input.status, actual, ctx.now());
      if (input.status !== 'completed') return;
      await xpRepo.grant(tx, userId, focusXp(actual), 'focus', `focus:${id}`);
      if (session.HabitId) {
        const habit = await habitsRepo.getRow(tx, userId, session.HabitId);
        const minutes = Math.round(actual / 60);
        if (habit && habit.HabitType === 'duration' && habit.Status === 'active' && minutes > 0) {
          const date = scope.today;
          const prev = await completionsRepo.get(tx, userId, habit.Id, date);
          const before = prev?.Status === 'done' ? Number(prev.Value) : 0;
          const value = before + minutes;
          if (prev) await completionsRepo.update(tx, userId, habit.Id, date, { value, status: 'done', note: prev.Note });
          else await completionsRepo.insert(tx, { habitId: habit.Id, userId, localDate: date, value, status: 'done', note: null });
          if (before < Number(habit.TargetValue) && value >= Number(habit.TargetValue)) {
            await xpRepo.grant(tx, userId, 10, 'completion', `completion:${habit.Id}:${date}`);
          }
        }
      }
    });
    return { session: toFocus((await focusRepo.get(ctx.db, userId, id))!), rewards };
  },
};

export const goalService = {
  async list(ctx: Ctx, userId: string) {
    const goals = await goalsRepo.list(ctx.db, userId);
    const ms = await goalsRepo.milestones(ctx.db, userId);
    return goals.map((g) => toGoal(g, ms.filter((m) => m.GoalId === g.Id)));
  },
  async get(ctx: Ctx, userId: string, id: string) {
    const g = await goalsRepo.get(ctx.db, userId, id);
    if (!g) throw notFound('Goal');
    const ms = (await goalsRepo.milestones(ctx.db, userId)).filter((m) => m.GoalId === id);
    return toGoal(g, ms);
  },
  async create(ctx: Ctx, userId: string, input: { title: string; description?: string | null; targetDate?: string | null; habitId?: string | null; milestones?: string[] }) {
    if (input.habitId && !(await habitsRepo.getRow(ctx.db, userId, input.habitId))) throw notFound('Habit');
    const id = await goalsRepo.create(ctx.db, userId, {
      title: input.title,
      description: input.description ?? null,
      targetDate: input.targetDate ?? null,
      habitId: input.habitId ?? null,
      milestones: input.milestones ?? [],
    });
    return this.get(ctx, userId, id);
  },
  async update(ctx: Ctx, userId: string, id: string, input: { title?: string; description?: string | null; targetDate?: string | null; habitId?: string | null; status?: 'active' | 'completed' | 'archived' }) {
    if (input.habitId && !(await habitsRepo.getRow(ctx.db, userId, input.habitId))) throw notFound('Habit');
    const { result } = await withRewards(ctx, userId, (tx) => goalsRepo.update(tx, userId, id, input));
    if (!result) throw notFound('Goal');
    return this.get(ctx, userId, id);
  },
  async remove(ctx: Ctx, userId: string, id: string) {
    if (!(await goalsRepo.delete(ctx.db, userId, id))) throw notFound('Goal');
  },
  async addMilestone(ctx: Ctx, userId: string, goalId: string, title: string) {
    if (!(await goalsRepo.get(ctx.db, userId, goalId))) throw notFound('Goal');
    await goalsRepo.addMilestone(ctx.db, goalId, title);
    return this.get(ctx, userId, goalId);
  },
  async updateMilestone(ctx: Ctx, userId: string, goalId: string, milestoneId: string, patch: { done?: boolean; title?: string }) {
    if (!(await goalsRepo.setMilestone(ctx.db, userId, milestoneId, { isDone: patch.done, title: patch.title }))) throw notFound('Milestone');
    return this.get(ctx, userId, goalId);
  },
  async deleteMilestone(ctx: Ctx, userId: string, goalId: string, milestoneId: string) {
    if (!(await goalsRepo.deleteMilestone(ctx.db, userId, milestoneId))) throw notFound('Milestone');
    return this.get(ctx, userId, goalId);
  },
};
