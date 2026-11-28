import { type Db, UniqueViolationError } from '../db/index.js';
import { newId } from '../lib/crypto.js';

export type NotificationType = 'reminder' | 'achievement' | 'level' | 'milestone' | 'challenge' | 'system';
export interface NotificationRow { Id: string; UserId: string; Type: NotificationType; Title: string; Body: string | null; Link: string | null; DedupeKey: string; ReadAt: string | null; CreatedAt: string }

export const notificationsRepo = {
  /** Idempotent: the (UserId, DedupeKey) UNIQUE constraint prevents duplicate notifications. */
  async create(db: Db, userId: string, n: { type: NotificationType; title: string; body?: string | null; link?: string | null; dedupeKey: string }): Promise<boolean> {
    try {
      await db.run(
        'INSERT INTO Notifications (Id, UserId, Type, Title, Body, Link, DedupeKey, ReadAt, CreatedAt) VALUES (@id, @userId, @type, @title, @body, @link, @dedupeKey, NULL, @now)',
        { id: newId(), userId, type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null, dedupeKey: n.dedupeKey, now: new Date() },
      );
      return true;
    } catch (e) {
      if (e instanceof UniqueViolationError) return false;
      throw e;
    }
  },
  async list(db: Db, userId: string, opts: { unreadOnly: boolean; limit: number; offset: number }) {
    const w = `UserId = @userId${opts.unreadOnly ? ' AND ReadAt IS NULL' : ''}`;
    const items = await db.all<NotificationRow>(`SELECT * FROM Notifications WHERE ${w} ORDER BY CreatedAt DESC, Id ${db.page(opts.limit, opts.offset)}`, { userId });
    const total = (await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM Notifications WHERE ${w}`, { userId }))?.n ?? 0;
    const unread = (await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM Notifications WHERE UserId = @userId AND ReadAt IS NULL', { userId }))?.n ?? 0;
    return { items, total, unread };
  },
  markRead: async (db: Db, userId: string, id: string) =>
    (await db.run('UPDATE Notifications SET ReadAt = @now WHERE Id = @id AND UserId = @userId AND ReadAt IS NULL', { id, userId, now: new Date() })).changes,
  markAllRead: async (db: Db, userId: string) =>
    (await db.run('UPDATE Notifications SET ReadAt = @now WHERE UserId = @userId AND ReadAt IS NULL', { userId, now: new Date() })).changes,
  delete: async (db: Db, userId: string, id: string) => (await db.run('DELETE FROM Notifications WHERE Id = @id AND UserId = @userId', { id, userId })).changes,
  exists: async (db: Db, userId: string, id: string) => !!(await db.get('SELECT Id FROM Notifications WHERE Id = @id AND UserId = @userId', { id, userId })),
};
