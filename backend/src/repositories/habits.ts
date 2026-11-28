/**
 * Habits, categories, schedules, pauses, reminders and completions.
 * Every query that touches private data is scoped by UserId (directly, or by joining
 * through Habits.UserId) — ownership is enforced in SQL, not only in application code.
 */
import type { Db } from '../db/index.js';
import type { CompletionRecord, Frequency, HabitDefinition, HabitStatus, HabitType, PausePeriod, ScheduleVersion } from '../domain/habits.js';
import { newId } from '../lib/crypto.js';
import type { LocalDate } from '../lib/dates.js';
import { maskToDays } from '../lib/dates.js';

export interface CategoryRow { Id: string; UserId: string; Name: string; Color: string; Icon: string; SortOrder: number; CreatedAt: string }
export interface HabitRow {
  Id: string; UserId: string; CategoryId: string | null; Name: string; Description: string | null; Notes: string | null;
  Icon: string; Color: string; HabitType: HabitType; TargetValue: number; Unit: string | null; Status: HabitStatus;
  StartDate: string; SortOrder: number; CreatedAt: string; UpdatedAt: string;
}
interface ScheduleRow { Id: string; HabitId: string; Frequency: Frequency; DaysMask: number; TimesPerWeek: number | null; EffectiveFrom: string }
interface PauseRow { Id: string; HabitId: string; StartDate: string; EndDate: string | null }
export interface ReminderRow { Id: string; HabitId: string; UserId: string; LocalTime: string; IsEnabled: number; LastSentLocalDate: string | null }
export interface CompletionRow { Id: string; HabitId: string; UserId: string; LocalDate: string; Value: number; Status: 'done' | 'skipped'; Note: string | null; CompletedAt: string; UpdatedAt: string }

export interface Category { id: string; name: string; color: string; icon: string; sortOrder: number }
export const toCategory = (r: CategoryRow): Category => ({ id: r.Id, name: r.Name, color: r.Color, icon: r.Icon, sortOrder: r.SortOrder });

export interface HabitBundle {
  row: HabitRow;
  def: HabitDefinition;
  reminders: ReminderRow[];
}

export interface HabitDto {
  id: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  notes: string | null;
  icon: string;
  color: string;
  type: HabitType;
  targetValue: number;
  unit: string | null;
  status: HabitStatus;
  startDate: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  schedule: { frequency: Frequency; days: number[]; timesPerWeek: number | null; effectiveFrom: string };
  reminders: { id: string; time: string; enabled: boolean }[];
}

export function toHabitDto(b: HabitBundle): HabitDto {
  const r = b.row;
  const s = b.def.schedules.at(-1)!;
  return {
    id: r.Id,
    categoryId: r.CategoryId,
    name: r.Name,
    description: r.Description,
    notes: r.Notes,
    icon: r.Icon,
    color: r.Color,
    type: r.HabitType,
    targetValue: Number(r.TargetValue),
    unit: r.Unit,
    status: r.Status,
    startDate: r.StartDate,
    sortOrder: r.SortOrder,
    createdAt: r.CreatedAt,
    updatedAt: r.UpdatedAt,
    schedule: { frequency: s.frequency, days: maskToDays(s.daysMask), timesPerWeek: s.timesPerWeek, effectiveFrom: s.effectiveFrom },
    reminders: b.reminders.map((x) => ({ id: x.Id, time: x.LocalTime, enabled: x.IsEnabled === 1 })),
  };
}

export const categoriesRepo = {
  list: (db: Db, userId: string) =>
    db.all<CategoryRow>('SELECT * FROM HabitCategories WHERE UserId = @userId ORDER BY SortOrder, Name', { userId }),
  get: (db: Db, userId: string, id: string) =>
    db.get<CategoryRow>('SELECT * FROM HabitCategories WHERE Id = @id AND UserId = @userId', { id, userId }),
  async create(db: Db, userId: string, c: { name: string; color: string; icon: string; sortOrder?: number }) {
    const id = newId();
    await db.run(
      'INSERT INTO HabitCategories (Id, UserId, Name, Color, Icon, SortOrder, CreatedAt) VALUES (@id, @userId, @name, @color, @icon, @sortOrder, @now)',
      { id, userId, name: c.name, color: c.color, icon: c.icon, sortOrder: c.sortOrder ?? 0, now: new Date() },
    );
    return id;
  },
  async update(db: Db, userId: string, id: string, c: { name?: string; color?: string; icon?: string; sortOrder?: number }) {
    const sets: string[] = [];
    const params: Record<string, string | number> = { id, userId };
    for (const [k, col] of [['name', 'Name'], ['color', 'Color'], ['icon', 'Icon'], ['sortOrder', 'SortOrder']] as const) {
      if (c[k] !== undefined) (sets.push(`${col} = @${k}`), (params[k] = c[k]!));
    }
    if (sets.length) await db.run(`UPDATE HabitCategories SET ${sets.join(', ')} WHERE Id = @id AND UserId = @userId`, params);
  },
  async delete(db: Db, userId: string, id: string) {
    return db.transaction(async (tx) => {
      await tx.run('UPDATE Habits SET CategoryId = NULL WHERE CategoryId = @id AND UserId = @userId', { id, userId });
      return (await tx.run('DELETE FROM HabitCategories WHERE Id = @id AND UserId = @userId', { id, userId })).changes;
    });
  },
};

export const habitsRepo = {
  /** Loads habits with their schedule history, pauses and reminders in four queries. */
  async loadBundles(db: Db, userId: string, opts: { habitId?: string; statuses?: HabitStatus[] } = {}): Promise<HabitBundle[]> {
    const habitFilter = opts.habitId ? ' AND h.Id = @habitId' : '';
    const p = { userId, habitId: opts.habitId ?? '' };
    const rows = await db.all<HabitRow>(`SELECT h.* FROM Habits h WHERE h.UserId = @userId${habitFilter} ORDER BY h.SortOrder, h.CreatedAt`, p);
    const wanted = opts.statuses ? rows.filter((r) => opts.statuses!.includes(r.Status)) : rows;
    if (wanted.length === 0) return [];
    // Sequential on purpose: this may run inside a transaction, where SQL Server allows
    // only one in-flight request per connection.
    const schedules = await db.all<ScheduleRow>(
      `SELECT s.* FROM HabitSchedules s JOIN Habits h ON h.Id = s.HabitId WHERE h.UserId = @userId${habitFilter} ORDER BY s.HabitId, s.EffectiveFrom`,
      p,
    );
    const pauses = await db.all<PauseRow>(
      `SELECT pz.* FROM HabitPauses pz JOIN Habits h ON h.Id = pz.HabitId WHERE h.UserId = @userId${habitFilter} ORDER BY pz.HabitId, pz.StartDate`,
      p,
    );
    const reminders = await db.all<ReminderRow>(
      `SELECT r.* FROM HabitReminders r WHERE r.UserId = @userId ${opts.habitId ? 'AND r.HabitId = @habitId' : ''} ORDER BY r.LocalTime`,
      p,
    );
    const group = <T extends { HabitId: string }>(xs: T[]) => {
      const m = new Map<string, T[]>();
      for (const x of xs) m.set(x.HabitId, [...(m.get(x.HabitId) ?? []), x]);
      return m;
    };
    const sBy = group(schedules);
    const pBy = group(pauses);
    const rBy = group(reminders);
    return wanted.map((row) => ({
      row,
      reminders: rBy.get(row.Id) ?? [],
      def: {
        id: row.Id,
        type: row.HabitType,
        targetValue: Number(row.TargetValue),
        startDate: row.StartDate,
        status: row.Status,
        schedules: (sBy.get(row.Id) ?? []).map<ScheduleVersion>((s) => ({
          frequency: s.Frequency,
          daysMask: s.DaysMask,
          timesPerWeek: s.TimesPerWeek,
          effectiveFrom: s.EffectiveFrom,
        })),
        pauses: (pBy.get(row.Id) ?? []).map<PausePeriod>((x) => ({ startDate: x.StartDate, endDate: x.EndDate })),
      },
    }));
  },

  getRow: (db: Db, userId: string, id: string) =>
    db.get<HabitRow>('SELECT * FROM Habits WHERE Id = @id AND UserId = @userId', { id, userId }),

  async insert(
    db: Db,
    userId: string,
    h: {
      categoryId: string | null; name: string; description: string | null; notes: string | null; icon: string; color: string;
      type: HabitType; targetValue: number; unit: string | null; startDate: LocalDate;
    },
  ) {
    const id = newId();
    const now = new Date();
    const maxSort = await db.get<{ m: number | null }>('SELECT MAX(SortOrder) AS m FROM Habits WHERE UserId = @userId', { userId });
    await db.run(
      `INSERT INTO Habits (Id, UserId, CategoryId, Name, Description, Notes, Icon, Color, HabitType, TargetValue, Unit, Status, StartDate, SortOrder, CreatedAt, UpdatedAt)
       VALUES (@id, @userId, @categoryId, @name, @description, @notes, @icon, @color, @type, @targetValue, @unit, 'active', @startDate, @sortOrder, @now, @now)`,
      { id, userId, ...h, sortOrder: (maxSort?.m ?? -1) + 1, now },
    );
    return id;
  },

  async update(db: Db, userId: string, id: string, patch: Partial<Record<'categoryId' | 'name' | 'description' | 'notes' | 'icon' | 'color' | 'targetValue' | 'unit' | 'sortOrder', string | number | null>>) {
    const cols: Record<string, string> = {
      categoryId: 'CategoryId', name: 'Name', description: 'Description', notes: 'Notes', icon: 'Icon', color: 'Color',
      targetValue: 'TargetValue', unit: 'Unit', sortOrder: 'SortOrder',
    };
    const sets: string[] = [];
    const params: Record<string, string | number | null | Date> = { id, userId, now: new Date() };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || !cols[k]) continue;
      sets.push(`${cols[k]} = @${k}`);
      params[k] = v;
    }
    if (sets.length) await db.run(`UPDATE Habits SET ${sets.join(', ')}, UpdatedAt = @now WHERE Id = @id AND UserId = @userId`, params);
  },

  async setStatus(db: Db, userId: string, id: string, status: HabitStatus) {
    await db.run('UPDATE Habits SET Status = @status, UpdatedAt = @now WHERE Id = @id AND UserId = @userId', { id, userId, status, now: new Date() });
  },

  async delete(db: Db, userId: string, id: string) {
    return db.transaction(async (tx) => {
      const p = { id, userId };
      const owned = await tx.get('SELECT Id FROM Habits WHERE Id = @id AND UserId = @userId', p);
      if (!owned) return 0;
      await tx.run('UPDATE Goals SET HabitId = NULL WHERE HabitId = @id AND UserId = @userId', p);
      await tx.run('UPDATE FocusSessions SET HabitId = NULL WHERE HabitId = @id AND UserId = @userId', p);
      await tx.run('DELETE FROM HabitCompletions WHERE HabitId = @id AND UserId = @userId', p);
      await tx.run('DELETE FROM HabitReminders WHERE HabitId = @id AND UserId = @userId', p);
      await tx.run('DELETE FROM HabitSchedules WHERE HabitId = @id', p);
      await tx.run('DELETE FROM HabitPauses WHERE HabitId = @id', p);
      return (await tx.run('DELETE FROM Habits WHERE Id = @id AND UserId = @userId', p)).changes;
    });
  },

  /** Adds a schedule version effective from `effectiveFrom` (replacing one that starts the same day). */
  async putSchedule(db: Db, habitId: string, s: { frequency: Frequency; daysMask: number; timesPerWeek: number | null }, effectiveFrom: LocalDate) {
    const existing = await db.get<{ Id: string }>('SELECT Id FROM HabitSchedules WHERE HabitId = @habitId AND EffectiveFrom = @effectiveFrom', { habitId, effectiveFrom });
    if (existing) {
      await db.run('UPDATE HabitSchedules SET Frequency = @frequency, DaysMask = @daysMask, TimesPerWeek = @timesPerWeek WHERE Id = @id', { id: existing.Id, ...s });
    } else {
      // Future-dated versions (if any) are superseded by the new schedule.
      await db.run('DELETE FROM HabitSchedules WHERE HabitId = @habitId AND EffectiveFrom > @effectiveFrom', { habitId, effectiveFrom });
      await db.run(
        'INSERT INTO HabitSchedules (Id, HabitId, Frequency, DaysMask, TimesPerWeek, EffectiveFrom, CreatedAt) VALUES (@id, @habitId, @frequency, @daysMask, @timesPerWeek, @effectiveFrom, @now)',
        { id: newId(), habitId, ...s, effectiveFrom, now: new Date() },
      );
    }
  },

  async openPause(db: Db, habitId: string, startDate: LocalDate) {
    await db.run('INSERT INTO HabitPauses (Id, HabitId, StartDate, EndDate, CreatedAt) VALUES (@id, @habitId, @startDate, NULL, @now)', {
      id: newId(), habitId, startDate, now: new Date(),
    });
  },
  /** Closes the open pause so the habit is scheduled again from `resumeDate`. */
  async closePause(db: Db, habitId: string, resumeDate: LocalDate, dayBefore: LocalDate) {
    const open = await db.get<PauseRow>('SELECT * FROM HabitPauses WHERE HabitId = @habitId AND EndDate IS NULL', { habitId });
    if (!open) return;
    if (open.StartDate >= resumeDate) await db.run('DELETE FROM HabitPauses WHERE Id = @id', { id: open.Id });
    else await db.run('UPDATE HabitPauses SET EndDate = @end WHERE Id = @id', { id: open.Id, end: dayBefore });
  },

  async replaceReminders(db: Db, userId: string, habitId: string, reminders: { time: string; enabled: boolean }[]) {
    await db.transaction(async (tx) => {
      await tx.run('DELETE FROM HabitReminders WHERE HabitId = @habitId AND UserId = @userId', { habitId, userId });
      const seen = new Set<string>();
      for (const r of reminders) {
        if (seen.has(r.time)) continue;
        seen.add(r.time);
        await tx.run(
          'INSERT INTO HabitReminders (Id, HabitId, UserId, LocalTime, IsEnabled, CreatedAt) VALUES (@id, @habitId, @userId, @time, @enabled, @now)',
          { id: newId(), habitId, userId, time: r.time, enabled: r.enabled, now: new Date() },
        );
      }
    });
  },
};

export const completionsRepo = {
  get: (db: Db, userId: string, habitId: string, localDate: LocalDate) =>
    db.get<CompletionRow>('SELECT * FROM HabitCompletions WHERE HabitId = @habitId AND LocalDate = @localDate AND UserId = @userId', { userId, habitId, localDate }),

  listForUser: (db: Db, userId: string, from: LocalDate, to: LocalDate) =>
    db.all<CompletionRow>(
      'SELECT * FROM HabitCompletions WHERE UserId = @userId AND LocalDate >= @from AND LocalDate <= @to ORDER BY LocalDate',
      { userId, from, to },
    ),

  listForHabit: (db: Db, userId: string, habitId: string, from: LocalDate, to: LocalDate) =>
    db.all<CompletionRow>(
      'SELECT * FROM HabitCompletions WHERE UserId = @userId AND HabitId = @habitId AND LocalDate >= @from AND LocalDate <= @to ORDER BY LocalDate DESC',
      { userId, habitId, from, to },
    ),

  async insert(db: Db, c: { habitId: string; userId: string; localDate: LocalDate; value: number; status: 'done' | 'skipped'; note: string | null }) {
    const now = new Date();
    await db.run(
      `INSERT INTO HabitCompletions (Id, HabitId, UserId, LocalDate, Value, Status, Note, CompletedAt, UpdatedAt)
       VALUES (@id, @habitId, @userId, @localDate, @value, @status, @note, @now, @now)`,
      { id: newId(), ...c, now },
    );
  },
  async update(db: Db, userId: string, habitId: string, localDate: LocalDate, c: { value: number; status: 'done' | 'skipped'; note: string | null }) {
    await db.run(
      'UPDATE HabitCompletions SET Value = @value, Status = @status, Note = @note, UpdatedAt = @now WHERE HabitId = @habitId AND LocalDate = @localDate AND UserId = @userId',
      { userId, habitId, localDate, ...c, now: new Date() },
    );
  },
  async delete(db: Db, userId: string, habitId: string, localDate: LocalDate) {
    return (await db.run('DELETE FROM HabitCompletions WHERE HabitId = @habitId AND LocalDate = @localDate AND UserId = @userId', { userId, habitId, localDate })).changes;
  },

  /** Analytical query (GROUP BY): completed records per category in a period. */
  categoryDistribution: (db: Db, userId: string, from: LocalDate, to: LocalDate) =>
    db.all<{ CategoryId: string | null; Name: string | null; Color: string | null; Completions: number }>(
      `SELECT h.CategoryId, c.Name, c.Color, COUNT(*) AS Completions
         FROM HabitCompletions hc
         JOIN Habits h ON h.Id = hc.HabitId
         LEFT JOIN HabitCategories c ON c.Id = h.CategoryId
        WHERE hc.UserId = @userId AND hc.Status = 'done' AND hc.LocalDate >= @from AND hc.LocalDate <= @to
        GROUP BY h.CategoryId, c.Name, c.Color
        ORDER BY Completions DESC`,
      { userId, from, to },
    ),

  /** Analytical query: total records and distinct active days. */
  totals: (db: Db, userId: string) =>
    db.get<{ Total: number; ActiveDays: number; FirstDate: string | null }>(
      `SELECT COUNT(*) AS Total, COUNT(DISTINCT LocalDate) AS ActiveDays, MIN(LocalDate) AS FirstDate
         FROM HabitCompletions WHERE UserId = @userId AND Status = 'done'`,
      { userId },
    ),
};

export function toCompletionRecord(r: CompletionRow): CompletionRecord {
  return { localDate: r.LocalDate, value: Number(r.Value), status: r.Status };
}
