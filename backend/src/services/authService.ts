import type { Db } from '../db/index.js';
import { UniqueViolationError } from '../db/index.js';
import { DUMMY_PASSWORD_HASH, hashPassword, newToken, sha256, verifyPassword } from '../lib/crypto.js';
import { isValidTimeZone } from '../lib/dates.js';
import { AppError, conflict, notFound, unauthorized } from '../lib/errors.js';
import { categoriesRepo } from '../repositories/habits.js';
import { sessionsRepo, toUser, usersRepo } from '../repositories/users.js';
import type { Ctx } from './context.js';

export const DEMO_EMAIL = 'demo@momentum.local';

export const DEFAULT_CATEGORIES = [
  { name: 'Health', color: '#10b981', icon: 'heart-pulse' },
  { name: 'Mind', color: '#8b5cf6', icon: 'brain' },
  { name: 'Learning', color: '#0ea5e9', icon: 'graduation-cap' },
  { name: 'Productivity', color: '#f59e0b', icon: 'target' },
  { name: 'Wellbeing', color: '#ec4899', icon: 'sparkles' },
];

export async function createDefaultCategories(db: Db, userId: string) {
  let i = 0;
  for (const c of DEFAULT_CATEGORIES) await categoriesRepo.create(db, userId, { ...c, sortOrder: i++ });
}

export const authService = {
  async register(ctx: Ctx, input: { email: string; password: string; displayName: string; timeZone?: string }, userAgent: string | null) {
    const tz = input.timeZone && isValidTimeZone(input.timeZone) ? input.timeZone : 'UTC';
    if (await usersRepo.findByEmail(ctx.db, input.email)) throw conflict('An account with that email already exists. Try signing in instead.');
    const passwordHash = await hashPassword(input.password);
    let userId: string;
    try {
      userId = await usersRepo.create(ctx.db, { email: input.email, displayName: input.displayName, passwordHash, timeZone: tz });
    } catch (e) {
      if (e instanceof UniqueViolationError) throw conflict('An account with that email already exists. Try signing in instead.');
      throw e;
    }
    await createDefaultCategories(ctx.db, userId);
    return this.createSession(ctx, userId, userAgent);
  },

  async login(ctx: Ctx, input: { email: string; password: string }, userAgent: string | null) {
    const row = await usersRepo.findByEmail(ctx.db, input.email);
    // Always run a hash comparison so response time doesn't reveal whether the email exists.
    const ok = await verifyPassword(input.password, row?.PasswordHash ?? DUMMY_PASSWORD_HASH);
    if (!row || !ok || !row.PasswordHash) throw new AppError(401, 'invalid_credentials', 'Incorrect email or password.');
    return this.createSession(ctx, row.Id, userAgent);
  },

  async demoLogin(ctx: Ctx, userAgent: string | null) {
    if (!ctx.config.demoMode) throw notFound('Demo mode');
    const row = await usersRepo.findByEmail(ctx.db, DEMO_EMAIL);
    if (!row || row.IsDemo !== 1) throw new AppError(404, 'demo_not_seeded', 'The demo account has not been created. Run `npm run db:seed`.');
    return this.createSession(ctx, row.Id, userAgent);
  },

  async createSession(ctx: Ctx, userId: string, userAgent: string | null) {
    const token = newToken();
    const expiresAt = new Date(ctx.now().getTime() + ctx.config.session.ttlHours * 3600_000);
    await sessionsRepo.create(ctx.db, { userId, tokenHash: sha256(token), expiresAt, userAgent });
    const user = toUser((await usersRepo.findById(ctx.db, userId))!);
    return { token, expiresAt, user };
  },

  /** Validates a session token; extends it (sliding expiry) when more than half has elapsed. */
  async resolve(ctx: Ctx, token: string) {
    const session = await sessionsRepo.findValid(ctx.db, sha256(token));
    if (!session) return null;
    const ttl = ctx.config.session.ttlHours * 3600_000;
    const remaining = new Date(session.ExpiresAt).getTime() - ctx.now().getTime();
    let expiresAt: Date | null = null;
    if (remaining < ttl / 2) {
      expiresAt = new Date(ctx.now().getTime() + ttl);
      await sessionsRepo.touch(ctx.db, session.Id, expiresAt);
    }
    return { userId: session.UserId, sessionId: session.Id, refreshedExpiry: expiresAt };
  },

  async logout(ctx: Ctx, token: string) {
    await sessionsRepo.deleteByTokenHash(ctx.db, sha256(token));
  },

  async changePassword(ctx: Ctx, userId: string, sessionId: string, input: { currentPassword?: string; newPassword: string }) {
    const row = await usersRepo.findById(ctx.db, userId);
    if (!row) throw unauthorized();
    if (row.IsDemo === 1) throw new AppError(403, 'demo_readonly', 'The demo account password cannot be changed.');
    if (row.PasswordHash && !(await verifyPassword(input.currentPassword ?? '', row.PasswordHash))) {
      throw new AppError(400, 'invalid_password', 'Your current password is incorrect.');
    }
    await usersRepo.setPasswordHash(ctx.db, userId, await hashPassword(input.newPassword));
    await sessionsRepo.deleteAllForUser(ctx.db, userId, sessionId); // sign out other devices
  },

  /** Microsoft Entra ID sign-in: find the linked account, or create a new one. */
  async signInWithEntra(ctx: Ctx, claims: { oid: string; email?: string; name?: string; tid?: string }, userAgent: string | null, linkToUserId?: string) {
    const linked = await usersRepo.findByEntraObjectId(ctx.db, claims.oid);
    if (linkToUserId) {
      if (linked && linked.Id !== linkToUserId) throw conflict('That Microsoft account is already linked to another Momentum account.');
      await usersRepo.setEntraObjectId(ctx.db, linkToUserId, claims.oid);
      return { linked: true as const };
    }
    if (linked) return { session: await this.createSession(ctx, linked.Id, userAgent) };
    const email = (claims.email ?? '').toLowerCase();
    if (!email) throw new AppError(400, 'entra_no_email', 'Your Microsoft account did not share an email address.');
    // Email addresses from Entra are not proof of ownership of an existing Momentum
    // account, so we never auto-link by email (prevents account takeover).
    if (await usersRepo.findByEmail(ctx.db, email)) {
      throw new AppError(409, 'entra_email_exists', 'An account with this email already exists. Sign in with your password, then link Microsoft in Settings.');
    }
    const userId = await usersRepo.create(ctx.db, { email, displayName: claims.name?.slice(0, 80) || email.split('@')[0]!, passwordHash: null, timeZone: 'UTC', entraObjectId: claims.oid });
    await createDefaultCategories(ctx.db, userId);
    return { session: await this.createSession(ctx, userId, userAgent) };
  },
};
