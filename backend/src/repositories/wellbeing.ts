/** Journal, mood, focus sessions and goals. All queries are scoped by UserId. */
import { type Db } from '../db/index.js';
import { newId } from '../lib/crypto.js';
import type { LocalDate } from '../lib/dates.js';

export interface JournalRow { Id: string; UserId: string; LocalDate: string; Kind: 'journal' | 'reflection'; Title: string | null; Body: string; Prompt: string | null; CreatedAt: string; UpdatedAt: string }
export interface MoodRow { Id: string; UserId: string; LocalDate: string; Mood: number; Energy: number | null; Note: string | null; CreatedAt: string; UpdatedAt: string }
export interface FocusRow { Id: string; UserId: string; HabitId: string | null; Mode: 'pomodoro' | 'custom'; PlannedMinutes: number; ActualSeconds: number; Status: 'running' | 'completed' | 'cancelled'; LocalDate: string; StartedAt: string; EndedAt: string | null }
export interface GoalRow { Id: string; UserId: string; HabitId: string | null; Title: string; Description: string | null; TargetDate: string | null; Status: 'active' | 'completed' | 'archived'; CompletedAt: string | null; CreatedAt: string; UpdatedAt: string }
export interface MilestoneRow { Id: string; GoalId: string; Title: string; IsDone: number; DoneAt: string | null; SortOrder: number }

export const journalRepo = {
  async list(db: Db, userId: string, opts: { kind?: string; q?: string; limit: number; offset: number }) {
    const where = ['UserId = @userId'];
    const params: Record<string, string> = { userId };
    if (opts.kind) (where.push('Kind = @kind'), (params.kind = opts.kind));
    if (opts.q) (where.push('(Title LIKE @q OR Body LIKE @q)'), (params.q = `%${opts.q.replace(/[%_[]/g, '')}%`));
    const w = where.join(' AND ');
    const items = await db.all<JournalRow>(`SELECT * FROM JournalEntries WHERE ${w} ORDER BY LocalDate DESC, CreatedAt DESC ${db.page(opts.limit, opts.offset)}`, params);
    const total = (await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM JournalEntries WHERE ${w}`, params))?.n ?? 0;
    return { items, total };
  },
  get: (db: Db, userId: string, id: string) => db.get<JournalRow>('SELECT * FROM JournalEntries WHERE Id = @id AND UserId = @userId', { id, userId }),
  reflectionFor: (db: Db, userId: string, localDate: LocalDate) =>
    db.get<JournalRow>("SELECT * FROM JournalEntries WHERE UserId = @userId AND LocalDate = @localDate AND Kind = 'reflection'", { userId, localDate }),
  async create(db: Db, userId: string, e: { localDate: LocalDate; kind: 'journal' | 'reflection'; title: string | null; body: string; prompt: string | null }) {
    const id = newId();
    const now = new Date();
    await db.run(
      'INSERT INTO JournalEntries (Id, UserId, LocalDate, Kind, Title, Body, Prompt, CreatedAt, UpdatedAt) VALUES (@id, @userId, @localDate, @kind, @title, @body, @prompt, @now, @now)',
      { id, userId, ...e, now },
    );
    return id;
  },
  async update(db: Db, userId: string, id: string, e: { title?: string | null; body?: string }) {
    const sets: string[] = [];
    const params: Record<string, string | null | Date> = { id, userId, now: new Date() };
    if (e.title !== undefined) (sets.push('Title = @title'), (params.title = e.title));
    if (e.body !== undefined) (sets.push('Body = @body'), (params.body = e.body));
    if (!sets.length) return 1;
    return (await db.run(`UPDATE JournalEntries SET ${sets.join(', ')}, UpdatedAt = @now WHERE Id = @id AND UserId = @userId`, params)).changes;
  },
  delete: async (db: Db, userId: string, id: string) => (await db.run('DELETE FROM JournalEntries WHERE Id = @id AND UserId = @userId', { id, userId })).changes,
  count: async (db: Db, userId: string) => (await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM JournalEntries WHERE UserId = @userId', { userId }))?.n ?? 0,
};

export const moodRepo = {
  list: (db: Db, userId: string, from: LocalDate, to: LocalDate) =>
    db.all<MoodRow>('SELECT * FROM MoodEntries WHERE UserId = @userId AND LocalDate >= @from AND LocalDate <= @to ORDER BY LocalDate', { userId, from, to }),
  get: (db: Db, userId: string, localDate: LocalDate) => db.get<MoodRow>('SELECT * FROM MoodEntries WHERE UserId = @userId AND LocalDate = @localDate', { userId, localDate }),
  async upsert(db: Db, userId: string, localDate: LocalDate, m: { mood: number; energy: number | null; note: string | null }) {
    return db.transaction(async (tx) => {
      const now = new Date();
      const existing = await tx.get<MoodRow>('SELECT * FROM MoodEntries WHERE UserId = @userId AND LocalDate = @localDate', { userId, localDate });
      if (existing) {
        await tx.run('UPDATE MoodEntries SET Mood = @mood, Energy = @energy, Note = @note, UpdatedAt = @now WHERE Id = @id', { id: existing.Id, ...m, now });
      } else {
        await tx.run(
          'INSERT INTO MoodEntries (Id, UserId, LocalDate, Mood, Energy, Note, CreatedAt, UpdatedAt) VALUES (@id, @userId, @localDate, @mood, @energy, @note, @now, @now)',
          { id: newId(), userId, localDate, ...m, now },
        );
      }
    });
  },
  delete: async (db: Db, userId: string, localDate: LocalDate) => (await db.run('DELETE FROM MoodEntries WHERE UserId = @userId AND LocalDate = @localDate', { userId, localDate })).changes,
  countDays: async (db: Db, userId: string) => (await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM MoodEntries WHERE UserId = @userId', { userId }))?.n ?? 0,
};

export const focusRepo = {
  async list(db: Db, userId: string, limit: number, offset: number) {
    const items = await db.all<FocusRow>(`SELECT * FROM FocusSessions WHERE UserId = @userId ORDER BY StartedAt DESC ${db.page(limit, offset)}`, { userId });
    const total = (await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM FocusSessions WHERE UserId = @userId', { userId }))?.n ?? 0;
    return { items, total };
  },
  listRange: (db: Db, userId: string, from: LocalDate, to: LocalDate) =>
    db.all<FocusRow>('SELECT * FROM FocusSessions WHERE UserId = @userId AND LocalDate >= @from AND LocalDate <= @to ORDER BY StartedAt', { userId, from, to }),
  get: (db: Db, userId: string, id: string) => db.get<FocusRow>('SELECT * FROM FocusSessions WHERE Id = @id AND UserId = @userId', { id, userId }),
  async create(db: Db, userId: string, f: { habitId: string | null; mode: 'pomodoro' | 'custom'; plannedMinutes: number; localDate: LocalDate; startedAt?: Date }) {
    const id = newId();
    await db.run(
      "INSERT INTO FocusSessions (Id, UserId, HabitId, Mode, PlannedMinutes, ActualSeconds, Status, LocalDate, StartedAt) VALUES (@id, @userId, @habitId, @mode, @plannedMinutes, 0, 'running', @localDate, @now)",
      { id, userId, habitId: f.habitId, mode: f.mode, plannedMinutes: f.plannedMinutes, localDate: f.localDate, now: f.startedAt ?? new Date() },
    );
    return id;
  },
  async finish(db: Db, userId: string, id: string, status: 'completed' | 'cancelled', actualSeconds: number, endedAt: Date = new Date()) {
    return (
      await db.run("UPDATE FocusSessions SET Status = @status, ActualSeconds = @actualSeconds, EndedAt = @now WHERE Id = @id AND UserId = @userId AND Status = 'running'", {
        id, userId, status, actualSeconds, now: endedAt,
      })
    ).changes;
  },
  countCompleted: async (db: Db, userId: string) =>
    (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM FocusSessions WHERE UserId = @userId AND Status = 'completed'", { userId }))?.n ?? 0,
  /** Analytical query: focus minutes per day. */
  minutesByDay: (db: Db, userId: string, from: LocalDate, to: LocalDate) =>
    db.all<{ LocalDate: string; Seconds: number; Sessions: number }>(
      "SELECT LocalDate, SUM(ActualSeconds) AS Seconds, COUNT(*) AS Sessions FROM FocusSessions WHERE UserId = @userId AND Status = 'completed' AND LocalDate >= @from AND LocalDate <= @to GROUP BY LocalDate ORDER BY LocalDate",
      { userId, from, to },
    ),
};

export const goalsRepo = {
  list: (db: Db, userId: string) => db.all<GoalRow>("SELECT * FROM Goals WHERE UserId = @userId ORDER BY CASE Status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, CreatedAt DESC", { userId }),
  get: (db: Db, userId: string, id: string) => db.get<GoalRow>('SELECT * FROM Goals WHERE Id = @id AND UserId = @userId', { id, userId }),
  milestones: (db: Db, userId: string) =>
    db.all<MilestoneRow>('SELECT m.* FROM GoalMilestones m JOIN Goals g ON g.Id = m.GoalId WHERE g.UserId = @userId ORDER BY m.GoalId, m.SortOrder, m.CreatedAt', { userId }),
  async create(db: Db, userId: string, g: { title: string; description: string | null; targetDate: string | null; habitId: string | null; milestones: string[] }) {
    const id = newId();
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx.run(
        "INSERT INTO Goals (Id, UserId, HabitId, Title, Description, TargetDate, Status, CreatedAt, UpdatedAt) VALUES (@id, @userId, @habitId, @title, @description, @targetDate, 'active', @now, @now)",
        { id, userId, habitId: g.habitId, title: g.title, description: g.description, targetDate: g.targetDate, now },
      );
      let i = 0;
      for (const title of g.milestones) {
        await tx.run('INSERT INTO GoalMilestones (Id, GoalId, Title, IsDone, SortOrder, CreatedAt) VALUES (@mid, @id, @title, 0, @sort, @now)', { mid: newId(), id, title, sort: i++, now });
      }
    });
    return id;
  },
  async update(db: Db, userId: string, id: string, g: { title?: string; description?: string | null; targetDate?: string | null; habitId?: string | null; status?: GoalRow['Status'] }) {
    const cols = { title: 'Title', description: 'Description', targetDate: 'TargetDate', habitId: 'HabitId', status: 'Status' } as const;
    const sets: string[] = [];
    const params: Record<string, string | null | Date> = { id, userId, now: new Date() };
    for (const [k, col] of Object.entries(cols)) {
      const v = g[k as keyof typeof g];
      if (v !== undefined) (sets.push(`${col} = @${k}`), (params[k] = v));
    }
    if (g.status === 'completed') sets.push('CompletedAt = @now');
    if (g.status === 'active') sets.push('CompletedAt = NULL');
    if (!sets.length) return 1;
    return (await db.run(`UPDATE Goals SET ${sets.join(', ')}, UpdatedAt = @now WHERE Id = @id AND UserId = @userId`, params)).changes;
  },
  async delete(db: Db, userId: string, id: string) {
    return db.transaction(async (tx) => {
      const owned = await tx.get('SELECT Id FROM Goals WHERE Id = @id AND UserId = @userId', { id, userId });
      if (!owned) return 0;
      await tx.run('DELETE FROM GoalMilestones WHERE GoalId = @id', { id });
      return (await tx.run('DELETE FROM Goals WHERE Id = @id AND UserId = @userId', { id, userId })).changes;
    });
  },
  async addMilestone(db: Db, goalId: string, title: string) {
    const max = await db.get<{ m: number | null }>('SELECT MAX(SortOrder) AS m FROM GoalMilestones WHERE GoalId = @goalId', { goalId });
    const id = newId();
    await db.run('INSERT INTO GoalMilestones (Id, GoalId, Title, IsDone, SortOrder, CreatedAt) VALUES (@id, @goalId, @title, 0, @sort, @now)', { id, goalId, title, sort: (max?.m ?? -1) + 1, now: new Date() });
    return id;
  },
  /** Milestone ownership is enforced by joining to Goals.UserId. */
  async setMilestone(db: Db, userId: string, milestoneId: string, patch: { isDone?: boolean; title?: string }) {
    const owned = await db.get<{ Id: string }>('SELECT m.Id FROM GoalMilestones m JOIN Goals g ON g.Id = m.GoalId WHERE m.Id = @milestoneId AND g.UserId = @userId', { milestoneId, userId });
    if (!owned) return 0;
    const sets: string[] = [];
    const params: Record<string, string | boolean | null | Date> = { milestoneId };
    if (patch.title !== undefined) (sets.push('Title = @title'), (params.title = patch.title));
    if (patch.isDone !== undefined) {
      sets.push('IsDone = @isDone', 'DoneAt = @doneAt');
      params.isDone = patch.isDone;
      params.doneAt = patch.isDone ? new Date() : null;
    }
    if (!sets.length) return 1;
    return (await db.run(`UPDATE GoalMilestones SET ${sets.join(', ')} WHERE Id = @milestoneId`, params)).changes;
  },
  async deleteMilestone(db: Db, userId: string, milestoneId: string) {
    const owned = await db.get('SELECT m.Id FROM GoalMilestones m JOIN Goals g ON g.Id = m.GoalId WHERE m.Id = @milestoneId AND g.UserId = @userId', { milestoneId, userId });
    if (!owned) return 0;
    return (await db.run('DELETE FROM GoalMilestones WHERE Id = @milestoneId', { milestoneId })).changes;
  },
  countCompleted: async (db: Db, userId: string) => (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM Goals WHERE UserId = @userId AND Status = 'completed'", { userId }))?.n ?? 0,
};
