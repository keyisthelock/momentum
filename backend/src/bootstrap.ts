import { type AppConfig, loadConfig } from './config/env.js';
import { loadKeyVaultSecrets } from './config/keyVault.js';
import { createDb, migrate } from './db/index.js';
import { createLogger, type Logger } from './lib/logger.js';
import type { Ctx } from './services/context.js';
import { createStorage } from './services/storage.js';

export async function bootstrap(opts: { migrate?: boolean; config?: AppConfig; log?: Logger } = {}): Promise<Ctx> {
  await loadKeyVaultSecrets();
  const config = opts.config ?? loadConfig();
  const log = opts.log ?? createLogger(config.logLevel, !config.isProduction);
  const db = await createDb(config.db);
  if (opts.migrate ?? (process.env.AUTO_MIGRATE ?? 'true') !== 'false') {
    await migrate(db, config.db.migrationsDir, (m) => log.info(m));
  }
  const storage = await createStorage(config.storage);
  log.info('momentum ready', { mode: config.appMode, db: config.db.driver, storage: storage.kind, demo: config.demoMode });
  return { db, config, storage, log, now: () => new Date() };
}
