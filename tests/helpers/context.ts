import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../backend/src/config/env.js';
import { createSqliteDb } from '../../backend/src/db/sqlite.js';
import { migrate } from '../../backend/src/db/index.js';
import { silentLogger } from '../../backend/src/lib/logger.js';
import type { Ctx } from '../../backend/src/services/context.js';
import { createLocalStorage } from '../../backend/src/services/storage.js';
import os from 'node:os';
import fs from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A fresh, fully-migrated in-memory database per test file, with a controllable clock. */
export async function testContext(nowIso = '2026-11-28T06:30:00Z'): Promise<Ctx & { setNow: (iso: string) => void }> {
  process.env.NODE_ENV = 'test';
  process.env.DEMO_MODE = 'true';
  const config = loadConfig();
  const db = createSqliteDb(':memory:');
  await migrate(db, path.join(root, 'database', 'migrations'));
  let now = new Date(nowIso);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'momentum-test-'));
  return {
    db,
    config: { ...config, storage: { ...config.storage, localDir: dir } },
    storage: createLocalStorage(dir),
    log: silentLogger,
    now: () => now,
    setNow: (iso: string) => {
      now = new Date(iso);
    },
  };
}
