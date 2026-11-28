/**
 * Scheduled background processing for Momentum (Azure Functions, Node v4 model).
 *
 * Every five minutes this timer asks the API to process due reminders. The reminder logic
 * lives in one place (backend/src/services/reminderService.ts) and is shared with local
 * development, where the API runs it in-process instead. Each reminder is delivered at
 * most once per user-local day, so retries and overlapping runs are harmless.
 *
 * The call is authenticated with a shared key that both apps read from Azure Key Vault
 * (via App Service Key Vault references) — it never appears in code or source control.
 */
import { app, type InvocationContext, type Timer } from '@azure/functions';

export async function processReminders(timer: Timer, context: InvocationContext): Promise<void> {
  const base = process.env.MOMENTUM_API_URL;
  const key = process.env.JOBS_API_KEY;
  if (!base || !key) {
    context.error('MOMENTUM_API_URL and JOBS_API_KEY must be configured.');
    return;
  }
  if (timer.isPastDue) context.warn('Timer is running late; catching up.');

  const res = await fetch(`${base.replace(/\/$/, '')}/api/internal/jobs/reminders`, {
    method: 'POST',
    headers: { 'x-jobs-key': key, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    // Throwing marks the invocation as failed in Application Insights (alertable).
    throw new Error(`Reminder job failed with HTTP ${res.status}`);
  }
  const summary = (await res.json()) as { reminders: number; sent: number; expiredSessions: number };
  context.log(`Reminders checked: ${summary.reminders}, sent: ${summary.sent}, expired sessions removed: ${summary.expiredSessions}`);
}

app.timer('processReminders', {
  schedule: '0 */5 * * * *', // every 5 minutes (NCRONTAB, includes seconds)
  runOnStartup: false,
  handler: processReminders,
});
