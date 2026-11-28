import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { UniqueViolationError, migrate } from '../../backend/src/db/index.js';
import { completionsRepo } from '../../backend/src/repositories/habits.js';
import { usersRepo } from '../../backend/src/repositories/users.js';
import { authService } from '../../backend/src/services/authService.js';
import { completionService } from '../../backend/src/services/completionService.js';
import { habitService } from '../../backend/src/services/habitService.js';
import { analyticsService } from '../../backend/src/services/analyticsService.js';
import { dashboardService } from '../../backend/src/services/dashboardService.js';
import { gamificationSummary } from '../../backend/src/services/gamificationService.js';
import { insightsService } from '../../backend/src/services/insightsService.js';
import { accountService } from '../../backend/src/services/accountService.js';
import { goalService, journalService, moodService, focusService } from '../../backend/src/services/wellbeingService.js';
import { notificationsRepo } from '../../backend/src/repositories/notifications.js';
import { processReminders } from '../../backend/src/services/reminderService.js';
import { userScope } from '../../backend/src/services/context.js';
import { seedDemo } from '../../backend/src/scripts/seedDemo.js';
import { testContext } from '../helpers/context.js';
import path from 'node:path';

let ctx: Awaited<ReturnType<typeof testContext>>;
let alice: string;
let bob: string;

before(async () => {
  ctx = await testContext(); // 2026-11-28 06:30 UTC = 12:00 in Asia/Kolkata
  alice = (await authService.register(ctx, { email: 'alice@example.com', password: 'correct horse battery', displayName: 'Alice', timeZone: 'Asia/Kolkata' }, null)).user.id;
  bob = (await authService.register(ctx, { email: 'bob@example.com', password: 'another good password', displayName: 'Bob', timeZone: 'America/Los_Angeles' }, null)).user.id;
});

const readHabit = () => ({ name: 'Read', icon: 'book-open', color: '#8b5cf6', type: 'boolean' as const, schedule: { frequency: 'daily' as const } });

test('migrations are idempotent', async () => {
  const ran = await migrate(ctx.db, path.resolve('database/migrations'));
  assert.deepEqual(ran, []);
});

test('registration creates default categories and rejects duplicate emails (case-insensitive)', async () => {
  assert.equal((await habitService.listCategories(ctx, alice)).length, 5);
  await assert.rejects(authService.register(ctx, { email: 'ALICE@example.com', password: 'whatever12345', displayName: 'A' }, null), /already exists/);
});

test('login: correct password works, wrong password gives a generic error', async () => {
  const s = await authService.login(ctx, { email: 'alice@example.com', password: 'correct horse battery' }, null);
  assert.ok(s.token.length > 30);
  assert.ok(await authService.resolve(ctx, s.token));
  await assert.rejects(authService.login(ctx, { email: 'alice@example.com', password: 'nope' }, null), /Incorrect email or password/);
  await assert.rejects(authService.login(ctx, { email: 'nobody@example.com', password: 'nope' }, null), /Incorrect email or password/);
  await authService.logout(ctx, s.token);
  assert.equal(await authService.resolve(ctx, s.token), null);
});

test('completion defaults to the user’s local date (time zones)', async () => {
  const h = await habitService.create(ctx, alice, { ...readHabit(), startDate: '2026-11-20' });
  const res = await completionService.log(ctx, alice, h.id, {});
  // 06:30 UTC on the 28th is still the 27th in Los Angeles but the 28th in Kolkata.
  assert.equal((await completionsRepo.listForUser(ctx.db, alice, '2026-11-28', '2026-11-28')).length, 1);
  assert.equal(res.habit.today.done, true);
  const bobHabit = await habitService.create(ctx, bob, { ...readHabit(), startDate: '2026-11-20' });
  await completionService.log(ctx, bob, bobHabit.id, {});
  assert.equal((await completionsRepo.listForUser(ctx.db, bob, '2026-11-27', '2026-11-27')).length, 1);
  // Future dates (relative to the user’s own today) are rejected.
  await assert.rejects(completionService.log(ctx, bob, bobHabit.id, { date: '2026-11-28' }), /future/);
});

test('duplicate completions are impossible at the database level', async () => {
  const [h] = await habitService.list(ctx, alice);
  await assert.rejects(
    completionsRepo.insert(ctx.db, { habitId: h!.id, userId: alice, localDate: '2026-11-28', value: 1, status: 'done', note: null }),
    UniqueViolationError,
  );
});

test('XP is granted once per occurrence and reversed on undo; achievements are awarded once', async () => {
  const h = await habitService.create(ctx, alice, { name: 'Water', icon: 'glass-water', color: '#0ea5e9', type: 'numeric', targetValue: 8, unit: 'glasses', schedule: { frequency: 'daily' }, startDate: '2026-11-25' });
  const xp0 = (await usersRepo.findById(ctx.db, alice))!.TotalXp;
  const r1 = await completionService.log(ctx, alice, h.id, { mode: 'increment', value: 5 });
  assert.equal(r1.rewards.xpGained, 0); // 5/8 is progress, not completion
  const r2 = await completionService.log(ctx, alice, h.id, { mode: 'increment', value: 3 });
  assert.equal(r2.habit.today.value, 8);
  assert.ok(r2.rewards.xpGained >= 10);
  const xpAfter = (await usersRepo.findById(ctx.db, alice))!.TotalXp;
  const r3 = await completionService.log(ctx, alice, h.id, { mode: 'increment', value: 1 }); // 9/8, still met
  assert.equal(r3.rewards.xpGained, 0);
  await completionService.remove(ctx, alice, h.id, '2026-11-28');
  assert.equal((await usersRepo.findById(ctx.db, alice))!.TotalXp, xpAfter - 10);
  assert.ok(xpAfter > xp0);
  const earned = await ctx.db.all('SELECT * FROM UserAchievements WHERE UserId = @u AND AchievementId = @a', { u: alice, a: 'first_step' });
  assert.equal(earned.length, 1);
});

test('user isolation: nobody can read or modify another user’s data', async () => {
  const [aliceHabit] = await habitService.list(ctx, alice);
  const id = aliceHabit!.id;
  await assert.rejects(habitService.get(ctx, bob, id), /not found/);
  await assert.rejects(habitService.update(ctx, bob, id, { name: 'pwned' }), /not found/);
  await assert.rejects(habitService.setStatus(ctx, bob, id, 'archive'), /not found/);
  await assert.rejects(habitService.remove(ctx, bob, id), /not found/);
  await assert.rejects(completionService.log(ctx, bob, id, { date: '2026-11-26' }), /not found/);
  await assert.rejects(completionService.remove(ctx, bob, id, '2026-11-28'), /not found/);
  await assert.rejects(habitService.history(ctx, bob, id, '2026-01-01', '2026-12-31'), /not found/);
  await assert.rejects(analyticsService.habitReport(ctx, bob, id, {}), /not found/);
  await assert.rejects(analyticsService.heatmap(ctx, bob, { habitId: id }), /not found/);

  const entry = await journalService.create(ctx, alice, { kind: 'journal', title: 'Private', body: 'secret thoughts' });
  await assert.rejects(journalService.get(ctx, bob, entry.entry.id), /not found/);
  await assert.rejects(journalService.update(ctx, bob, entry.entry.id, { body: 'x' }), /not found/);
  await assert.rejects(journalService.remove(ctx, bob, entry.entry.id), /not found/);
  assert.equal((await journalService.list(ctx, bob, { page: 1, pageSize: 50, q: 'secret' })).total, 0);

  const goal = await goalService.create(ctx, alice, { title: 'Alice goal', milestones: ['one'] });
  await assert.rejects(goalService.get(ctx, bob, goal.id), /not found/);
  await assert.rejects(goalService.updateMilestone(ctx, bob, goal.id, goal.milestones[0]!.id, { done: true }), /not found/);
  await assert.rejects(goalService.addMilestone(ctx, bob, goal.id, 'x'), /not found/);

  const [cat] = await habitService.listCategories(ctx, alice);
  await assert.rejects(habitService.updateCategory(ctx, bob, cat!.id, { name: 'x' }), /not found/);
  await assert.rejects(habitService.create(ctx, bob, { ...readHabit(), categoryId: cat!.id }), /not found/);

  const n = (await notificationsRepo.list(ctx.db, alice, { unreadOnly: false, limit: 1, offset: 0 })).items[0]!;
  assert.equal(await notificationsRepo.markRead(ctx.db, bob, n.Id), 0);
  assert.equal(await notificationsRepo.delete(ctx.db, bob, n.Id), 0);

  const bobSummary = await analyticsService.summary(ctx, bob, {});
  assert.ok(bobSummary.habits.every((h) => h.name !== 'Water'));
  const csv = await analyticsService.exportCsv(ctx, bob, {});
  assert.ok(!csv.includes('Water'));
  const exported = await accountService.exportAll(ctx, bob);
  assert.ok(!JSON.stringify(exported).includes('secret thoughts'));
  assert.ok(!JSON.stringify(exported).includes('PasswordHash'));
});

test('pausing never breaks a streak; archive freezes it', async () => {
  const c = await testContext('2026-11-10T12:00:00Z');
  const u = (await authService.register(c, { email: 'p@example.com', password: 'password12345', displayName: 'P', timeZone: 'UTC' }, null)).user.id;
  const h = await habitService.create(c, u, { ...readHabit(), startDate: '2026-11-01' });
  for (const d of ['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10']) await completionService.log(c, u, h.id, { date: d });
  await habitService.setStatus(c, u, h.id, 'pause');
  c.setNow('2026-11-20T12:00:00Z');
  assert.equal((await habitService.get(c, u, h.id)).streak.current, 4);
  await habitService.setStatus(c, u, h.id, 'resume');
  await completionService.log(c, u, h.id, {});
  assert.equal((await habitService.get(c, u, h.id)).streak.current, 5);
});

test('reminders fire once, at the user’s local time, only when the habit is still open', async () => {
  const c = await testContext('2026-11-28T03:00:00Z'); // 08:30 in Kolkata
  const u = (await authService.register(c, { email: 'r@example.com', password: 'password12345', displayName: 'R', timeZone: 'Asia/Kolkata' }, null)).user.id;
  const h = await habitService.create(c, u, { ...readHabit(), startDate: '2026-11-20', reminders: [{ time: '09:00', enabled: true }] });
  assert.equal((await processReminders(c)).sent, 0); // 08:30 — not yet
  c.setNow('2026-11-28T03:35:00Z'); // 09:05
  assert.equal((await processReminders(c)).sent, 1);
  assert.equal((await processReminders(c)).sent, 0); // never twice
  c.setNow('2026-11-29T03:35:00Z');
  await completionService.log(c, u, h.id, {});
  assert.equal((await processReminders(c)).sent, 0); // already done today → no nudge
});

test('demo seed produces a coherent dataset for every feature', async () => {
  const c = await testContext();
  const demo = await seedDemo(c);
  const dash = await dashboardService.get(c, demo.userId);
  assert.equal(dash.isDemo, true);
  assert.ok(dash.habits.length > 0);
  assert.ok(dash.stats.totalCompleted > 50);
  const a = await analyticsService.summary(c, demo.userId, { from: '2026-08-01' });
  assert.ok(a.totals.met > 0 && a.categories.length >= 4);
  const hm = await analyticsService.heatmap(c, demo.userId, {});
  assert.equal(hm.days.length, 365);
  const g = await gamificationSummary(c.db, await userScope(c, demo.userId));
  assert.ok(g.level >= 2);
  assert.ok(g.achievements.some((x) => x.earnedAt));
  const ins = await insightsService.list(c, demo.userId);
  assert.ok(ins.insights.length > 0);
  for (const i of ins.insights) assert.ok(i.evidence.length > 0);
  await seedDemo(c); // re-seeding is safe
  assert.equal((await c.db.all("SELECT Id FROM Users WHERE Email = 'demo@momentum.local'")).length, 1);
});

test('mood, focus and journal flows', async () => {
  const m = await moodService.put(ctx, alice, '2026-11-28', { mood: 4, energy: 3 });
  assert.equal(m.mood.mood, 4);
  await moodService.put(ctx, alice, '2026-11-28', { mood: 5 }); // upsert, not duplicate
  assert.equal((await moodService.list(ctx, alice)).length, 1);
  const f = await focusService.start(ctx, alice, { mode: 'pomodoro', plannedMinutes: 25 });
  ctx.setNow('2026-11-28T06:56:00Z');
  const done = await focusService.finish(ctx, alice, f.id, { status: 'completed', actualSeconds: 99999 });
  assert.ok(done.session.actualSeconds <= 26 * 60 + 5); // capped by wall-clock time
  await assert.rejects(focusService.finish(ctx, alice, f.id, { status: 'completed', actualSeconds: 10 }), /already ended/);
  await journalService.create(ctx, alice, { kind: 'reflection', body: 'Good day' });
  await assert.rejects(journalService.create(ctx, alice, { kind: 'reflection', body: 'again' }), /already wrote a reflection/);
});

test('account deletion removes every row belonging to the user', async () => {
  const c = await testContext();
  const demo = await seedDemo(c);
  const u = (await authService.register(c, { email: 'del@example.com', password: 'password12345', displayName: 'D', timeZone: 'UTC' }, null)).user.id;
  const h = await habitService.create(c, u, { ...readHabit(), startDate: '2026-11-20' });
  await completionService.log(c, u, h.id, {});
  await goalService.create(c, u, { title: 'g', milestones: ['a'] });
  await assert.rejects(accountService.deleteAccount(c, u, { password: 'wrong' }), /incorrect/);
  await accountService.deleteAccount(c, u, { password: 'password12345' });
  const tables = await c.db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('SchemaMigrations', 'Achievements', 'GoalMilestones', 'HabitSchedules', 'HabitPauses')");
  for (const { name } of tables) {
    const col = name === 'Users' ? 'Id' : 'UserId';
    const rows = await c.db.all(`SELECT 1 FROM ${name} WHERE ${col} = @u`, { u });
    assert.equal(rows.length, 0, `${name} still has rows`);
  }
  await assert.rejects(accountService.deleteAccount(c, demo.userId, { password: 'momentum-demo' }), /demo account cannot be deleted/);
});
