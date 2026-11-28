import { computeStreak, type Frequency, type HabitType, todayState } from '../domain/habits.js';
import { type LocalDate, addDays, ALL_DAYS_MASK, daysToMask } from '../lib/dates.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { UniqueViolationError } from '../db/index.js';
import { categoriesRepo, completionsRepo, habitsRepo, toCategory, toHabitDto, type HabitBundle } from '../repositories/habits.js';
import { type Ctx, loadHabitData, userScope, type UserScope } from './context.js';

export interface ScheduleInput {
  frequency: Frequency;
  days?: number[];
  timesPerWeek?: number | null;
}

export interface HabitInput {
  name: string;
  description?: string | null;
  notes?: string | null;
  icon: string;
  color: string;
  categoryId?: string | null;
  type: HabitType;
  targetValue?: number;
  unit?: string | null;
  startDate?: LocalDate;
  schedule: ScheduleInput;
  reminders?: { time: string; enabled: boolean }[];
}

function normaliseSchedule(type: HabitType, s: ScheduleInput) {
  if (type === 'weekly_target' || s.frequency === 'weekly') {
    if (type !== 'weekly_target') throw badRequest('Only weekly-target habits can use a weekly schedule.');
    const times = s.timesPerWeek ?? 3;
    if (times < 1 || times > 7) throw badRequest('Times per week must be between 1 and 7.');
    return { frequency: 'weekly' as const, daysMask: ALL_DAYS_MASK, timesPerWeek: times };
  }
  if (s.frequency === 'custom') {
    const mask = daysToMask(s.days ?? []);
    if (mask === 0) throw badRequest('Choose at least one day for a custom schedule.');
    return { frequency: mask === ALL_DAYS_MASK ? ('daily' as const) : ('custom' as const), daysMask: mask, timesPerWeek: null };
  }
  return { frequency: 'daily' as const, daysMask: ALL_DAYS_MASK, timesPerWeek: null };
}

function defaultTarget(type: HabitType, target?: number) {
  if (type === 'numeric' || type === 'duration') {
    if (!target || target <= 0) throw badRequest('Measurable habits need a target greater than zero.');
    return target;
  }
  return 1;
}

async function assertCategory(ctx: Ctx, userId: string, categoryId: string | null | undefined) {
  if (!categoryId) return null;
  if (!(await categoriesRepo.get(ctx.db, userId, categoryId))) throw notFound('Category');
  return categoryId;
}

export function decorate(b: HabitBundle, scope: UserScope, completions: Map<string, import('../domain/habits.js').CompletionRecord>) {
  const streak = computeStreak(b.def, completions, scope.today, scope.weekStartsOn);
  return { ...toHabitDto(b), today: todayState(b.def, completions, scope.today, scope.weekStartsOn), streak };
}

export const habitService = {
  async list(ctx: Ctx, userId: string, status?: 'active' | 'paused' | 'archived') {
    const scope = await userScope(ctx, userId);
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today);
    return data.bundles
      .filter((b) => (status ? b.row.Status === status : b.row.Status !== 'archived'))
      .map((b) => decorate(b, scope, data.completions.get(b.row.Id)!));
  },

  async get(ctx: Ctx, userId: string, habitId: string) {
    const scope = await userScope(ctx, userId);
    const data = await loadHabitData(ctx.db, userId, '1900-01-01', scope.today, { habitId });
    const b = data.bundles[0];
    if (!b) throw notFound('Habit');
    return decorate(b, scope, data.completions.get(b.row.Id)!);
  },

  async create(ctx: Ctx, userId: string, input: HabitInput) {
    const scope = await userScope(ctx, userId);
    const startDate = input.startDate ?? scope.today;
    if (startDate > addDays(scope.today, 365)) throw badRequest('Start date is too far in the future.');
    const categoryId = await assertCategory(ctx, userId, input.categoryId);
    const schedule = normaliseSchedule(input.type, input.schedule);
    const id = await ctx.db.transaction(async (tx) => {
      const habitId = await habitsRepo.insert(tx, userId, {
        categoryId,
        name: input.name,
        description: input.description ?? null,
        notes: input.notes ?? null,
        icon: input.icon,
        color: input.color,
        type: input.type,
        targetValue: defaultTarget(input.type, input.targetValue),
        unit: input.type === 'duration' ? 'minutes' : (input.unit ?? null),
        startDate,
      });
      await habitsRepo.putSchedule(tx, habitId, schedule, startDate);
      if (input.reminders?.length) await habitsRepo.replaceReminders(tx, userId, habitId, input.reminders);
      return habitId;
    });
    return this.get(ctx, userId, id);
  },

  async update(ctx: Ctx, userId: string, habitId: string, input: Partial<HabitInput>) {
    const scope = await userScope(ctx, userId);
    const [bundle] = await habitsRepo.loadBundles(ctx.db, userId, { habitId });
    if (!bundle) throw notFound('Habit');
    if (input.type && input.type !== bundle.row.HabitType) throw badRequest('A habit’s type cannot be changed. Create a new habit instead.');
    const type = bundle.row.HabitType;
    const categoryId = input.categoryId === undefined ? undefined : await assertCategory(ctx, userId, input.categoryId);
    await ctx.db.transaction(async (tx) => {
      await habitsRepo.update(tx, userId, habitId, {
        name: input.name,
        description: input.description,
        notes: input.notes,
        icon: input.icon,
        color: input.color,
        categoryId,
        targetValue: input.targetValue !== undefined ? defaultTarget(type, input.targetValue) : undefined,
        unit: type === 'duration' ? undefined : input.unit,
      });
      if (input.schedule) {
        const next = normaliseSchedule(type, input.schedule);
        const cur = bundle.def.schedules.at(-1)!;
        if (next.frequency !== cur.frequency || next.daysMask !== cur.daysMask || next.timesPerWeek !== cur.timesPerWeek) {
          // A new version from today keeps past streaks evaluated against the old schedule.
          const from = bundle.row.StartDate > scope.today ? bundle.row.StartDate : scope.today;
          await habitsRepo.putSchedule(tx, habitId, next, from);
        }
      }
      if (input.reminders) await habitsRepo.replaceReminders(tx, userId, habitId, input.reminders);
    });
    return this.get(ctx, userId, habitId);
  },

  async setStatus(ctx: Ctx, userId: string, habitId: string, action: 'pause' | 'resume' | 'archive' | 'unarchive') {
    const scope = await userScope(ctx, userId);
    const row = await habitsRepo.getRow(ctx.db, userId, habitId);
    if (!row) throw notFound('Habit');
    // If today's occurrence is already logged, the pause starts tomorrow so today still counts.
    const loggedToday = !!(await completionsRepo.get(ctx.db, userId, habitId, scope.today));
    const pauseFrom = loggedToday ? addDays(scope.today, 1) : scope.today;
    await ctx.db.transaction(async (tx) => {
      if (action === 'pause') {
        if (row.Status !== 'active') throw conflict('Only active habits can be paused.');
        await habitsRepo.openPause(tx, habitId, pauseFrom);
        await habitsRepo.setStatus(tx, userId, habitId, 'paused');
      } else if (action === 'resume') {
        if (row.Status !== 'paused') throw conflict('This habit is not paused.');
        await habitsRepo.closePause(tx, habitId, scope.today, addDays(scope.today, -1));
        await habitsRepo.setStatus(tx, userId, habitId, 'active');
      } else if (action === 'archive') {
        if (row.Status === 'archived') return;
        if (row.Status === 'paused') await habitsRepo.closePause(tx, habitId, scope.today, addDays(scope.today, -1));
        // Archiving is modelled as an open pause, so the habit's history stays intact and
        // its streak is frozen rather than decaying.
        await habitsRepo.openPause(tx, habitId, pauseFrom);
        await habitsRepo.setStatus(tx, userId, habitId, 'archived');
      } else {
        if (row.Status !== 'archived') throw conflict('This habit is not archived.');
        await habitsRepo.closePause(tx, habitId, scope.today, addDays(scope.today, -1));
        await habitsRepo.setStatus(tx, userId, habitId, 'active');
      }
    });
    return this.get(ctx, userId, habitId);
  },

  async remove(ctx: Ctx, userId: string, habitId: string) {
    if ((await habitsRepo.delete(ctx.db, userId, habitId)) === 0) throw notFound('Habit');
  },

  async reorder(ctx: Ctx, userId: string, ids: string[]) {
    await ctx.db.transaction(async (tx) => {
      let i = 0;
      for (const id of ids) await habitsRepo.update(tx, userId, id, { sortOrder: i++ });
    });
  },

  async history(ctx: Ctx, userId: string, habitId: string, from: LocalDate, to: LocalDate) {
    if (!(await habitsRepo.getRow(ctx.db, userId, habitId))) throw notFound('Habit');
    const rows = await completionsRepo.listForHabit(ctx.db, userId, habitId, from, to);
    return rows.map((r) => ({ date: r.LocalDate, value: Number(r.Value), status: r.Status, note: r.Note, completedAt: r.CompletedAt, updatedAt: r.UpdatedAt }));
  },

  // Categories
  async listCategories(ctx: Ctx, userId: string) {
    return (await categoriesRepo.list(ctx.db, userId)).map(toCategory);
  },
  async createCategory(ctx: Ctx, userId: string, c: { name: string; color: string; icon: string }) {
    try {
      const id = await categoriesRepo.create(ctx.db, userId, c);
      return toCategory((await categoriesRepo.get(ctx.db, userId, id))!);
    } catch (e) {
      if (e instanceof UniqueViolationError) throw conflict('You already have a category with that name.');
      throw e;
    }
  },
  async updateCategory(ctx: Ctx, userId: string, id: string, c: { name?: string; color?: string; icon?: string; sortOrder?: number }) {
    if (!(await categoriesRepo.get(ctx.db, userId, id))) throw notFound('Category');
    try {
      await categoriesRepo.update(ctx.db, userId, id, c);
    } catch (e) {
      if (e instanceof UniqueViolationError) throw conflict('You already have a category with that name.');
      throw e;
    }
    return toCategory((await categoriesRepo.get(ctx.db, userId, id))!);
  },
  async deleteCategory(ctx: Ctx, userId: string, id: string) {
    if ((await categoriesRepo.delete(ctx.db, userId, id)) === 0) throw notFound('Category');
  },
};
