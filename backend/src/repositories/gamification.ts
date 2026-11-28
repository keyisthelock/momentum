import { type Db, UniqueViolationError } from '../db/index.js';
import { newId } from '../lib/crypto.js';
import type { LocalDate } from '../lib/dates.js';

export interface AchievementRow { Id: string; Name: string; Description: string; Icon: string; Tier: 'bronze' | 'silver' | 'gold'; XpReward: number; SortOrder: number }
export interface ChallengeRow { Id: string; UserId: string; WeekStart: string; Code: string; Title: string; Target: number; XpReward: number; CompletedAt: string | null }

export const achievementsRepo = {
  catalogue: (db: Db) => db.all<AchievementRow>('SELECT * FROM Achievements ORDER BY SortOrder'),
  earned: (db: Db, userId: string) =>
    db.all<{ AchievementId: string; EarnedAt: string }>('SELECT AchievementId, EarnedAt FROM UserAchievements WHERE UserId = @userId ORDER BY EarnedAt DESC', { userId }),
  /** Returns false if already earned — the UNIQUE constraint makes this race-safe. */
  async award(db: Db, userId: string, achievementId: string): Promise<boolean> {
    try {
      await db.run('INSERT INTO UserAchievements (Id, UserId, AchievementId, EarnedAt) VALUES (@id, @userId, @achievementId, @now)', {
        id: newId(), userId, achievementId, now: new Date(),
      });
      return true;
    } catch (e) {
      if (e instanceof UniqueViolationError) return false;
      throw e;
    }
  },
};

export const xpRepo = {
  /** Records an XP grant exactly once per SourceKey. Returns whether it was newly recorded. */
  async grant(db: Db, userId: string, amount: number, reason: 'completion' | 'achievement' | 'challenge' | 'focus', sourceKey: string): Promise<boolean> {
    if (amount <= 0) return false;
    try {
      await db.run('INSERT INTO ExperienceTransactions (Id, UserId, Amount, Reason, SourceKey, CreatedAt) VALUES (@id, @userId, @amount, @reason, @sourceKey, @now)', {
        id: newId(), userId, amount, reason, sourceKey, now: new Date(),
      });
    } catch (e) {
      if (e instanceof UniqueViolationError) return false;
      throw e;
    }
    await db.run('UPDATE Users SET TotalXp = TotalXp + @amount WHERE Id = @userId', { userId, amount });
    return true;
  },
  /** Reverses a grant (used when a completion is undone). Returns the amount removed. */
  async revoke(db: Db, userId: string, sourceKey: string): Promise<number> {
    const row = await db.get<{ Id: string; Amount: number }>('SELECT Id, Amount FROM ExperienceTransactions WHERE UserId = @userId AND SourceKey = @sourceKey', { userId, sourceKey });
    if (!row) return 0;
    await db.run('DELETE FROM ExperienceTransactions WHERE Id = @id', { id: row.Id });
    await db.run('UPDATE Users SET TotalXp = CASE WHEN TotalXp - @amount < 0 THEN 0 ELSE TotalXp - @amount END WHERE Id = @userId', { userId, amount: row.Amount });
    return row.Amount;
  },
  recent: (db: Db, userId: string, limit: number) =>
    db.all<{ Amount: number; Reason: string; SourceKey: string; CreatedAt: string }>(
      `SELECT Amount, Reason, SourceKey, CreatedAt FROM ExperienceTransactions WHERE UserId = @userId ORDER BY CreatedAt DESC ${db.page(limit, 0)}`,
      { userId },
    ),
  /** Analytical query: XP earned per reason. */
  byReason: (db: Db, userId: string) =>
    db.all<{ Reason: string; Total: number }>('SELECT Reason, SUM(Amount) AS Total FROM ExperienceTransactions WHERE UserId = @userId GROUP BY Reason', { userId }),
};

export const challengesRepo = {
  forWeek: (db: Db, userId: string, weekStart: LocalDate) =>
    db.all<ChallengeRow>('SELECT * FROM WeeklyChallenges WHERE UserId = @userId AND WeekStart = @weekStart ORDER BY Code', { userId, weekStart }),
  async insertIfMissing(db: Db, userId: string, weekStart: LocalDate, c: { code: string; title: string; target: number; xpReward: number }) {
    try {
      await db.run(
        'INSERT INTO WeeklyChallenges (Id, UserId, WeekStart, Code, Title, Target, XpReward, CompletedAt, CreatedAt) VALUES (@id, @userId, @weekStart, @code, @title, @target, @xpReward, NULL, @now)',
        { id: newId(), userId, weekStart, ...c, now: new Date() },
      );
    } catch (e) {
      if (!(e instanceof UniqueViolationError)) throw e;
    }
  },
  async markCompleted(db: Db, userId: string, id: string) {
    return (await db.run('UPDATE WeeklyChallenges SET CompletedAt = @now WHERE Id = @id AND UserId = @userId AND CompletedAt IS NULL', { id, userId, now: new Date() })).changes > 0;
  },
};
