import type { Db } from '../db/index.js';
import { newId } from '../lib/crypto.js';

export interface UserRow {
  Id: string;
  Email: string;
  DisplayName: string;
  PasswordHash: string | null;
  EntraObjectId: string | null;
  TimeZone: string;
  AvatarBlobName: string | null;
  TotalXp: number;
  IsDemo: number;
  CreatedAt: string;
  UpdatedAt: string;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  timeZone: string;
  hasAvatar: boolean;
  hasPassword: boolean;
  microsoftLinked: boolean;
  totalXp: number;
  isDemo: boolean;
  createdAt: string;
}

export function toUser(r: UserRow): User {
  return {
    id: r.Id,
    email: r.Email,
    displayName: r.DisplayName,
    timeZone: r.TimeZone,
    hasAvatar: !!r.AvatarBlobName,
    hasPassword: !!r.PasswordHash,
    microsoftLinked: !!r.EntraObjectId,
    totalXp: r.TotalXp,
    isDemo: r.IsDemo === 1,
    createdAt: r.CreatedAt,
  };
}

export interface Preferences {
  theme: 'system' | 'light' | 'dark';
  weekStartsOn: 0 | 1;
  reducedMotion: boolean;
  celebrationsEnabled: boolean;
  showStreaks: boolean;
  reminderNotifications: boolean;
  insightsEnabled: boolean;
  aiCoachEnabled: boolean;
  aiCoachIncludeMood: boolean;
  telemetryEnabled: boolean;
  hideJournalPreviews: boolean;
  pomodoroFocusMinutes: number;
  pomodoroBreakMinutes: number;
}

const PREF_COLUMNS: Record<keyof Preferences, string> = {
  theme: 'Theme',
  weekStartsOn: 'WeekStartsOn',
  reducedMotion: 'ReducedMotion',
  celebrationsEnabled: 'CelebrationsEnabled',
  showStreaks: 'ShowStreaks',
  reminderNotifications: 'ReminderNotifications',
  insightsEnabled: 'InsightsEnabled',
  aiCoachEnabled: 'AiCoachEnabled',
  aiCoachIncludeMood: 'AiCoachIncludeMood',
  telemetryEnabled: 'TelemetryEnabled',
  hideJournalPreviews: 'HideJournalPreviews',
  pomodoroFocusMinutes: 'PomodoroFocusMinutes',
  pomodoroBreakMinutes: 'PomodoroBreakMinutes',
};
const BOOL_PREFS = new Set<keyof Preferences>([
  'reducedMotion',
  'celebrationsEnabled',
  'showStreaks',
  'reminderNotifications',
  'insightsEnabled',
  'aiCoachEnabled',
  'aiCoachIncludeMood',
  'telemetryEnabled',
  'hideJournalPreviews',
]);

export const usersRepo = {
  async findById(db: Db, id: string) {
    return db.get<UserRow>('SELECT * FROM Users WHERE Id = @id', { id });
  },
  async findByEmail(db: Db, email: string) {
    return db.get<UserRow>('SELECT * FROM Users WHERE Email = @email', { email: email.toLowerCase() });
  },
  async findByEntraObjectId(db: Db, oid: string) {
    return db.get<UserRow>('SELECT * FROM Users WHERE EntraObjectId = @oid', { oid });
  },
  async create(
    db: Db,
    u: { email: string; displayName: string; passwordHash: string | null; timeZone: string; entraObjectId?: string | null; isDemo?: boolean },
  ): Promise<string> {
    const id = newId();
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO Users (Id, Email, DisplayName, PasswordHash, EntraObjectId, TimeZone, TotalXp, IsDemo, CreatedAt, UpdatedAt)
         VALUES (@id, @email, @displayName, @passwordHash, @entra, @tz, 0, @isDemo, @now, @now)`,
        {
          id,
          email: u.email.toLowerCase(),
          displayName: u.displayName,
          passwordHash: u.passwordHash,
          entra: u.entraObjectId ?? null,
          tz: u.timeZone,
          isDemo: u.isDemo ?? false,
          now,
        },
      );
      await tx.run('INSERT INTO UserPreferences (UserId, UpdatedAt) VALUES (@id, @now)', { id, now });
    });
    return id;
  },
  async update(db: Db, id: string, patch: { displayName?: string; timeZone?: string; email?: string }) {
    const sets: string[] = [];
    const params: Record<string, string | Date> = { id, now: new Date() };
    if (patch.displayName !== undefined) (sets.push('DisplayName = @displayName'), (params.displayName = patch.displayName));
    if (patch.timeZone !== undefined) (sets.push('TimeZone = @timeZone'), (params.timeZone = patch.timeZone));
    if (patch.email !== undefined) (sets.push('Email = @email'), (params.email = patch.email.toLowerCase()));
    if (sets.length === 0) return;
    await db.run(`UPDATE Users SET ${sets.join(', ')}, UpdatedAt = @now WHERE Id = @id`, params);
  },
  async setPasswordHash(db: Db, id: string, hash: string) {
    await db.run('UPDATE Users SET PasswordHash = @hash, UpdatedAt = @now WHERE Id = @id', { id, hash, now: new Date() });
  },
  async setEntraObjectId(db: Db, id: string, oid: string) {
    await db.run('UPDATE Users SET EntraObjectId = @oid, UpdatedAt = @now WHERE Id = @id', { id, oid, now: new Date() });
  },
  async setAvatar(db: Db, id: string, blobName: string | null) {
    await db.run('UPDATE Users SET AvatarBlobName = @blobName, UpdatedAt = @now WHERE Id = @id', { id, blobName, now: new Date() });
  },
  async addXp(db: Db, id: string, amount: number) {
    // Never below zero; the CHECK constraint enforces it at the database level too.
    await db.run('UPDATE Users SET TotalXp = CASE WHEN TotalXp + @amount < 0 THEN 0 ELSE TotalXp + @amount END WHERE Id = @id', { id, amount });
  },

  /**
   * Deletes a user and all of their data in one transaction. Children are removed
   * explicitly (rather than relying on cascades) so behaviour is identical in SQL Server,
   * which forbids multiple cascade paths.
   */
  async deleteCompletely(db: Db, id: string) {
    await db.transaction(async (tx) => {
      const p = { id };
      await tx.run('DELETE FROM HabitCompletions WHERE UserId = @id', p);
      await tx.run('DELETE FROM HabitReminders WHERE UserId = @id', p);
      await tx.run('UPDATE Goals SET HabitId = NULL WHERE UserId = @id', p);
      await tx.run('UPDATE FocusSessions SET HabitId = NULL WHERE UserId = @id', p);
      await tx.run('DELETE FROM HabitSchedules WHERE HabitId IN (SELECT Id FROM Habits WHERE UserId = @id)', p);
      await tx.run('DELETE FROM HabitPauses WHERE HabitId IN (SELECT Id FROM Habits WHERE UserId = @id)', p);
      await tx.run('DELETE FROM Habits WHERE UserId = @id', p);
      await tx.run('DELETE FROM HabitCategories WHERE UserId = @id', p);
      await tx.run('DELETE FROM GoalMilestones WHERE GoalId IN (SELECT Id FROM Goals WHERE UserId = @id)', p);
      for (const t of ['Goals', 'FocusSessions', 'JournalEntries', 'MoodEntries', 'Notifications', 'UserAchievements', 'ExperienceTransactions', 'WeeklyChallenges', 'Sessions', 'UserPreferences']) {
        await tx.run(`DELETE FROM ${t} WHERE UserId = @id`, p);
      }
      await tx.run('DELETE FROM Users WHERE Id = @id', p);
    });
  },
};

export const preferencesRepo = {
  async get(db: Db, userId: string): Promise<Preferences> {
    const r = await db.get<Record<string, unknown>>('SELECT * FROM UserPreferences WHERE UserId = @userId', { userId });
    if (!r) throw new Error('Preferences row missing');
    const out = {} as Record<string, unknown>;
    for (const [key, col] of Object.entries(PREF_COLUMNS)) {
      const v = r[col];
      out[key] = BOOL_PREFS.has(key as keyof Preferences) ? v === 1 : v;
    }
    return out as unknown as Preferences;
  },
  async update(db: Db, userId: string, patch: Partial<Preferences>) {
    const sets: string[] = [];
    const params: Record<string, string | number | boolean | Date> = { userId, now: new Date() };
    for (const [key, value] of Object.entries(patch)) {
      const col = PREF_COLUMNS[key as keyof Preferences];
      if (!col || value === undefined) continue;
      sets.push(`${col} = @${key}`);
      params[key] = value as string | number | boolean;
    }
    if (sets.length === 0) return;
    await db.run(`UPDATE UserPreferences SET ${sets.join(', ')}, UpdatedAt = @now WHERE UserId = @userId`, params);
  },
};

export interface SessionRow {
  Id: string;
  UserId: string;
  TokenHash: string;
  CreatedAt: string;
  ExpiresAt: string;
  LastSeenAt: string;
}

export const sessionsRepo = {
  async create(db: Db, s: { userId: string; tokenHash: string; expiresAt: Date; userAgent: string | null }) {
    const now = new Date();
    await db.run(
      `INSERT INTO Sessions (Id, UserId, TokenHash, CreatedAt, ExpiresAt, LastSeenAt, UserAgent)
       VALUES (@id, @userId, @tokenHash, @now, @expiresAt, @now, @ua)`,
      { id: newId(), userId: s.userId, tokenHash: s.tokenHash, now, expiresAt: s.expiresAt, ua: s.userAgent?.slice(0, 300) ?? null },
    );
  },
  async findValid(db: Db, tokenHash: string) {
    return db.get<SessionRow>('SELECT * FROM Sessions WHERE TokenHash = @tokenHash AND ExpiresAt > @now', { tokenHash, now: new Date() });
  },
  async touch(db: Db, id: string, expiresAt: Date) {
    await db.run('UPDATE Sessions SET LastSeenAt = @now, ExpiresAt = @expiresAt WHERE Id = @id', { id, now: new Date(), expiresAt });
  },
  async deleteByTokenHash(db: Db, tokenHash: string) {
    await db.run('DELETE FROM Sessions WHERE TokenHash = @tokenHash', { tokenHash });
  },
  async deleteAllForUser(db: Db, userId: string, exceptId?: string) {
    await db.run('DELETE FROM Sessions WHERE UserId = @userId AND Id <> @exceptId', { userId, exceptId: exceptId ?? '' });
  },
  async deleteExpired(db: Db) {
    return (await db.run('DELETE FROM Sessions WHERE ExpiresAt <= @now', { now: new Date() })).changes;
  },
};
