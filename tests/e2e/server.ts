/** Starts a fresh API + built frontend for end-to-end tests (fresh database each run). */
import fs from 'node:fs';
import path from 'node:path';
import { bootstrap } from '../../backend/src/bootstrap.js';
import { repoRoot } from '../../backend/src/config/env.js';
import { createApp } from '../../backend/src/http/app.js';
import { seedDemo } from '../../backend/src/scripts/seedDemo.js';

const dbFile = path.resolve(repoRoot, 'backend', process.env.SQLITE_PATH ?? './data/e2e.db');
for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) fs.rmSync(f, { force: true });
if (!fs.existsSync(path.join(repoRoot, 'frontend', 'dist', 'index.html'))) {
  console.error('frontend/dist is missing — run `npm run build -w frontend` first.');
  process.exit(1);
}
const ctx = await bootstrap();
await seedDemo(ctx);
createApp(ctx).listen(Number(process.env.PORT ?? 4100), () => console.log('e2e server ready'));
