import { loadConfig } from '../config/env.js';
import { loadKeyVaultSecrets } from '../config/keyVault.js';
import { createDb, migrate } from '../db/index.js';

await loadKeyVaultSecrets();
const config = loadConfig();
const db = await createDb(config.db);
const ran = await migrate(db, config.db.migrationsDir, console.log);
console.log(ran.length ? `Applied ${ran.length} migration(s) to ${config.db.driver}.` : `Database (${config.db.driver}) is up to date.`);
await db.close();
