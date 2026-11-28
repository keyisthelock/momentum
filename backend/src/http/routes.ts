import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { Ctx } from '../services/context.js';
import { accountController } from './controllers/accountController.js';
import { authController } from './controllers/authController.js';
import { habitController } from './controllers/habitController.js';
import { insightController } from './controllers/insightController.js';
import { wellbeingController } from './controllers/wellbeingController.js';
import { ah, jobKey, requireAuth } from './middleware.js';

export function apiRouter(ctx: Ctx): Router {
  const r = Router();
  const auth = authController(ctx);
  const habits = habitController(ctx);
  const insights = insightController(ctx);
  const wb = wellbeingController(ctx);
  const account = accountController(ctx);

  const isTest = ctx.config.nodeEnv === 'test';
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: isTest ? 1000 : 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many attempts. Please wait a few minutes and try again.' } },
  });
  const coachLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, keyGenerator: (req) => req.auth?.userId ?? req.ip ?? 'anon' });

  r.get('/health', ah(async (_req, res) => {
    const started = Date.now();
    await ctx.db.get('SELECT 1 AS ok');
    res.json({ status: 'ok', database: ctx.config.db.driver, latencyMs: Date.now() - started, mode: ctx.config.appMode });
  }));

  // Authentication
  r.get('/auth/csrf', ah(auth.csrf));
  r.get('/auth/providers', ah(auth.providers));
  r.post('/auth/register', authLimiter, ah(auth.register));
  r.post('/auth/login', authLimiter, ah(auth.login));
  r.post('/auth/demo', authLimiter, ah(auth.demo));
  r.post('/auth/logout', ah(auth.logout));
  r.get('/auth/session', ah(auth.session));
  r.get('/auth/me', requireAuth, ah(auth.me));
  r.post('/auth/password', requireAuth, authLimiter, ah(auth.changePassword));
  r.get('/auth/microsoft/start', authLimiter, ah(auth.microsoftStart));
  r.get('/auth/microsoft/callback', ah(auth.microsoftCallback));

  // Background jobs (machine-to-machine; authenticated by key, CSRF-exempt)
  r.post('/internal/jobs/reminders', jobKey(ctx), ah(account.runReminders));

  // Everything below requires a signed-in user.
  r.use(requireAuth);

  r.get('/dashboard', ah(insights.dashboard));

  r.get('/habits', ah(habits.list));
  r.post('/habits', ah(habits.create));
  r.post('/habits/reorder', ah(habits.reorder));
  r.get('/habits/:id', ah(habits.get));
  r.patch('/habits/:id', ah(habits.update));
  r.delete('/habits/:id', ah(habits.remove));
  for (const a of ['pause', 'resume', 'archive', 'unarchive'] as const) r.post(`/habits/:id/${a}`, ah(habits.action(a)));
  r.get('/habits/:id/history', ah(habits.history));
  r.get('/habits/:id/report', ah(insights.habitReport));
  r.post('/habits/:id/completions', ah(habits.logCompletion));
  r.delete('/habits/:id/completions/:date', ah(habits.deleteCompletion));

  r.get('/completions', ah(habits.listCompletions));
  r.get('/categories', ah(habits.listCategories));
  r.post('/categories', ah(habits.createCategory));
  r.patch('/categories/:id', ah(habits.updateCategory));
  r.delete('/categories/:id', ah(habits.deleteCategory));

  r.get('/analytics/summary', ah(insights.summary));
  r.get('/analytics/heatmap', ah(insights.heatmap));
  r.get('/analytics/export.csv', ah(insights.exportCsv));
  r.get('/gamification', ah(insights.gamification));
  r.get('/insights', ah(insights.insights));
  r.post('/insights/coach', coachLimiter, ah(insights.coach));

  r.get('/journal', ah(wb.listJournal));
  r.get('/journal/today', ah(wb.todayReflection));
  r.post('/journal', ah(wb.createJournal));
  r.get('/journal/:id', ah(wb.getJournal));
  r.patch('/journal/:id', ah(wb.updateJournal));
  r.delete('/journal/:id', ah(wb.deleteJournal));

  r.get('/mood', ah(wb.listMood));
  r.put('/mood/:date', ah(wb.putMood));
  r.delete('/mood/:date', ah(wb.deleteMood));

  r.get('/focus-sessions', ah(wb.listFocus));
  r.post('/focus-sessions', ah(wb.startFocus));
  r.post('/focus-sessions/:id/finish', ah(wb.finishFocus));

  r.get('/goals', ah(wb.listGoals));
  r.post('/goals', ah(wb.createGoal));
  r.get('/goals/:id', ah(wb.getGoal));
  r.patch('/goals/:id', ah(wb.updateGoal));
  r.delete('/goals/:id', ah(wb.deleteGoal));
  r.post('/goals/:id/milestones', ah(wb.addMilestone));
  r.patch('/goals/:id/milestones/:milestoneId', ah(wb.updateMilestone));
  r.delete('/goals/:id/milestones/:milestoneId', ah(wb.deleteMilestone));

  r.patch('/users/me', ah(account.updateProfile));
  r.get('/users/me/preferences', ah(account.getPreferences));
  r.patch('/users/me/preferences', ah(account.updatePreferences));
  r.put('/users/me/avatar', ah(account.uploadAvatar));
  r.get('/users/me/avatar', ah(account.getAvatar));
  r.delete('/users/me/avatar', ah(account.deleteAvatar));
  r.get('/users/me/export', ah(account.exportData));
  r.post('/users/me/delete', authLimiter, ah(account.deleteAccount));

  r.get('/notifications', ah(account.listNotifications));
  r.post('/notifications/read-all', ah(account.readAllNotifications));
  r.post('/notifications/:id/read', ah(account.readNotification));
  r.delete('/notifications/:id', ah(account.deleteNotification));

  return r;
}
