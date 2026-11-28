import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '../config/env.js';
import { createSqliteDb } from './sqlite.js';
import type { Db } from './types.js';

export * from './types.js';

export async function createDb(config: AppConfig['db']): Promise<Db> {
  if (config.driver === 'mssql') {
    const { createMssqlDb } = await import('./mssql.js');
    return createMssqlDb(config.mssql);
  }
  return createSqliteDb(config.sqlitePath);
}

/**
 * Forward-only, versioned migrations. Each file in database/migrations/<dialect>/ runs
 * exactly once, inside a transaction, and is recorded in SchemaMigrations.
 */
export async function migrate(db: Db, migrationsRoot: string, log: (m: string) => void = () => undefined): Promise<string[]> {
  const dir = path.join(migrationsRoot, db.dialect);
  if (db.dialect === 'sqlite') {
    await db.exec('CREATE TABLE IF NOT EXISTS SchemaMigrations (Version TEXT PRIMARY KEY, AppliedAt TEXT NOT NULL);');
  } else {
    await db.exec(`IF OBJECT_ID(N'dbo.SchemaMigrations', N'U') IS NULL
      CREATE TABLE dbo.SchemaMigrations (Version VARCHAR(100) NOT NULL PRIMARY KEY, AppliedAt DATETIME2(3) NOT NULL);`);
  }
  const applied = new Set((await db.all<{ Version: string }>('SELECT Version FROM SchemaMigrations')).map((r) => r.Version));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const ran: string[] = [];
  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) continue;
    const script = fs.readFileSync(path.join(dir, file), 'utf8');
    await db.transaction(async (tx) => {
      await tx.exec(script);
      await tx.run('INSERT INTO SchemaMigrations (Version, AppliedAt) VALUES (@version, @now)', { version, now: new Date() });
    });
    log(`[migrate] applied ${version}`);
    ran.push(version);
  }
  return ran;
}
