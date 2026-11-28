import { verifyPassword } from '../lib/crypto.js';
import { isValidTimeZone } from '../lib/dates.js';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { preferencesRepo, type Preferences, toUser, usersRepo } from '../repositories/users.js';
import type { Ctx } from './context.js';

const MAX_AVATAR_BYTES = 1024 * 1024;

/** Detects the real image type from its magic bytes (never trust the client's MIME type). */
export function sniffImage(buf: Buffer): { ext: '.png' | '.jpg' | '.webp'; type: string } | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: '.png', type: 'image/png' };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', type: 'image/jpeg' };
  if (buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return { ext: '.webp', type: 'image/webp' };
  return null;
}

export const accountService = {
  async me(ctx: Ctx, userId: string) {
    const row = await usersRepo.findById(ctx.db, userId);
    if (!row) throw notFound('User');
    return { user: toUser(row), preferences: await preferencesRepo.get(ctx.db, userId) };
  },

  async updateProfile(ctx: Ctx, userId: string, input: { displayName?: string; timeZone?: string }) {
    if (input.timeZone && !isValidTimeZone(input.timeZone)) throw badRequest('Unknown time zone.');
    await usersRepo.update(ctx.db, userId, input);
    return this.me(ctx, userId);
  },

  async updatePreferences(ctx: Ctx, userId: string, patch: Partial<Preferences>) {
    await preferencesRepo.update(ctx.db, userId, patch);
    return preferencesRepo.get(ctx.db, userId);
  },

  async setAvatar(ctx: Ctx, userId: string, dataUrl: string) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) throw badRequest('Upload a PNG, JPEG or WebP image.');
    const buf = Buffer.from(m[2]!, 'base64');
    if (buf.length > MAX_AVATAR_BYTES) throw badRequest('Images must be 1 MB or smaller.');
    const kind = sniffImage(buf);
    if (!kind) throw badRequest('That file is not a valid PNG, JPEG or WebP image.');
    const row = await usersRepo.findById(ctx.db, userId);
    if (!row) throw notFound('User');
    const name = `users/${userId}/avatar-${Date.now()}${kind.ext}`;
    await ctx.storage.put(name, buf, kind.type);
    await usersRepo.setAvatar(ctx.db, userId, name);
    if (row.AvatarBlobName) await ctx.storage.delete(row.AvatarBlobName).catch(() => undefined);
    return this.me(ctx, userId);
  },

  async getAvatar(ctx: Ctx, userId: string) {
    const row = await usersRepo.findById(ctx.db, userId);
    if (!row?.AvatarBlobName) throw notFound('Avatar');
    const file = await ctx.storage.get(row.AvatarBlobName);
    if (!file) throw notFound('Avatar');
    return file;
  },

  async removeAvatar(ctx: Ctx, userId: string) {
    const row = await usersRepo.findById(ctx.db, userId);
    if (row?.AvatarBlobName) {
      await ctx.storage.delete(row.AvatarBlobName).catch(() => undefined);
      await usersRepo.setAvatar(ctx.db, userId, null);
    }
  },

  /** Complete machine-readable export of everything stored about the user (data portability). */
  async exportAll(ctx: Ctx, userId: string) {
    const q = (sql: string) => ctx.db.all(sql, { userId });
    const user = await usersRepo.findById(ctx.db, userId);
    if (!user) throw notFound('User');
    const { PasswordHash: _ph, ...safeUser } = user;
    return {
      exportedAt: ctx.now().toISOString(),
      format: 'momentum-export/v1',
      user: safeUser,
      preferences: await preferencesRepo.get(ctx.db, userId),
      categories: await q('SELECT * FROM HabitCategories WHERE UserId = @userId'),
      habits: await q('SELECT * FROM Habits WHERE UserId = @userId'),
      schedules: await q('SELECT s.* FROM HabitSchedules s JOIN Habits h ON h.Id = s.HabitId WHERE h.UserId = @userId'),
      pauses: await q('SELECT p.* FROM HabitPauses p JOIN Habits h ON h.Id = p.HabitId WHERE h.UserId = @userId'),
      reminders: await q('SELECT * FROM HabitReminders WHERE UserId = @userId'),
      completions: await q('SELECT * FROM HabitCompletions WHERE UserId = @userId ORDER BY LocalDate'),
      goals: await q('SELECT * FROM Goals WHERE UserId = @userId'),
      milestones: await q('SELECT m.* FROM GoalMilestones m JOIN Goals g ON g.Id = m.GoalId WHERE g.UserId = @userId'),
      journal: await q('SELECT * FROM JournalEntries WHERE UserId = @userId ORDER BY LocalDate'),
      moods: await q('SELECT * FROM MoodEntries WHERE UserId = @userId ORDER BY LocalDate'),
      focusSessions: await q('SELECT * FROM FocusSessions WHERE UserId = @userId ORDER BY StartedAt'),
      achievements: await q('SELECT * FROM UserAchievements WHERE UserId = @userId'),
      experience: await q('SELECT * FROM ExperienceTransactions WHERE UserId = @userId ORDER BY CreatedAt'),
      challenges: await q('SELECT * FROM WeeklyChallenges WHERE UserId = @userId'),
      notifications: await q('SELECT * FROM Notifications WHERE UserId = @userId ORDER BY CreatedAt'),
    };
  },

  /** Permanently deletes the account and every record and file belonging to it. */
  async deleteAccount(ctx: Ctx, userId: string, confirm: { password?: string; email?: string }) {
    const row = await usersRepo.findById(ctx.db, userId);
    if (!row) throw notFound('User');
    if (row.IsDemo === 1) throw new AppError(403, 'demo_readonly', 'The shared demo account cannot be deleted.');
    const ok = row.PasswordHash
      ? await verifyPassword(confirm.password ?? '', row.PasswordHash)
      : (confirm.email ?? '').toLowerCase() === row.Email.toLowerCase();
    if (!ok) throw new AppError(400, 'confirmation_failed', row.PasswordHash ? 'Your password is incorrect.' : 'Type your email address to confirm.');
    if (row.AvatarBlobName) await ctx.storage.delete(row.AvatarBlobName).catch(() => undefined);
    await usersRepo.deleteCompletely(ctx.db, userId);
  },
};
