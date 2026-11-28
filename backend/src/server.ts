import { bootstrap } from './bootstrap.js';
import { createApp } from './http/app.js';
import { initTelemetry } from './http/telemetry.js';
import { processReminders } from './services/reminderService.js';

// Telemetry first, so outgoing dependencies (SQL, Blob) are auto-instrumented.
await initTelemetry(process.env.APPLICATIONINSIGHTS_CONNECTION_STRING, console.log);
const ctx = await bootstrap();
const app = createApp(ctx);

const server = app.listen(ctx.config.port, () => {
  ctx.log.info(`API listening on http://localhost:${ctx.config.port}/api (docs: /api/docs)`);
});

// Local development: run the reminder job in-process every minute. In Azure this is
// disabled and an Azure Functions timer trigger calls POST /api/internal/jobs/reminders.
let timer: NodeJS.Timeout | undefined;
if (ctx.config.jobs.inProcessScheduler) {
  timer = setInterval(() => {
    processReminders(ctx).catch((err) => ctx.log.error('reminder job failed', { err }));
  }, 60_000);
  timer.unref();
}

const shutdown = (signal: string) => {
  ctx.log.info(`received ${signal}, shutting down`);
  if (timer) clearInterval(timer);
  server.close(() => {
    ctx.db.close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
