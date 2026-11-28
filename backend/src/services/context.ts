import type { AppConfig } from '../config/env.js';
import type { Db } from '../db/index.js';
import { type CompletionRecord } from '../domain/habits.js';
import { type LocalDate, todayIn } from '../lib/dates.js';
import { notFound } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';
import { completionsRepo, habitsRepo, type HabitBundle, toCompletionRecord } from '../repositories/habits.js';
import { preferencesRepo, type Preferences, toUser, type User, usersRepo } from '../repositories/users.js';
import type { Storage } from './storage.js';

/** Everything a service needs; created once at startup and passed explicitly (easy to test). */
export interface Ctx {
  db: Db;
  config: AppConfig;
  storage: Storage;
  log: Logger;
  now: () => Date;
}

export interface UserScope {
  user: User;
  prefs: Preferences;
  today: LocalDate;
  weekStartsOn: 0 | 1;
}

export async function userScope(ctx: Ctx, userId: string, db: Db = ctx.db): Promise<UserScope> {
  const row = await usersRepo.findById(db, userId);
  if (!row) throw notFound('User');
  const prefs = await preferencesRepo.get(db, userId);
  return { user: toUser(row), prefs, today: todayIn(row.TimeZone, ctx.now()), weekStartsOn: prefs.weekStartsOn };
}

export interface HabitData {
  bundles: HabitBundle[];
  completions: Map<string, Map<LocalDate, CompletionRecord>>;
}

/** Loads a user's habits plus their completion records (from `from` through today). */
export async function loadHabitData(db: Db, userId: string, from: LocalDate, to: LocalDate, opts: { habitId?: string } = {}): Promise<HabitData> {
  const bundles = await habitsRepo.loadBundles(db, userId, { habitId: opts.habitId });
  const rows = opts.habitId
    ? await completionsRepo.listForHabit(db, userId, opts.habitId, from, to)
    : await completionsRepo.listForUser(db, userId, from, to);
  const completions = new Map<string, Map<LocalDate, CompletionRecord>>();
  for (const b of bundles) completions.set(b.row.Id, new Map());
  for (const r of rows) completions.get(r.HabitId)?.set(r.LocalDate, toCompletionRecord(r));
  return { bundles, completions };
}

/** Earliest date we ever need to look at for this user's streaks. */
export function earliestStart(bundles: HabitBundle[], fallback: LocalDate): LocalDate {
  return bundles.reduce((min, b) => (b.row.StartDate < min ? b.row.StartDate : min), fallback);
}
