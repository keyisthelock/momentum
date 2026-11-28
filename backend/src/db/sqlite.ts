/**
 * SQLite adapter for local development, built on Node's built-in `node:sqlite`
 * (Node >= 22.13) — no native modules to compile, which keeps setup trivial on Windows,
 * macOS and Linux. Writes are serialised through an async lock so that a transaction
 * spanning several awaits can never interleave with another request's statements.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { type Db, type SqlParams, ForeignKeyViolationError, UniqueViolationError, referencedParams } from './types.js';

const require = createRequire(import.meta.url);

class AsyncLock {
  private tail: Promise<void> = Promise.resolve();
  async acquire(): Promise<() => void> {
    let release!: () => void;
    const next = new Promise<void>((r) => (release = r));
    const prev = this.tail;
    this.tail = prev.then(() => next);
    await prev;
    return release;
  }
}

function toSqliteParams(sql: string, params: SqlParams = {}): Record<string, string | number | null> {
  const wanted = referencedParams(sql);
  const out: Record<string, string | number | null> = {};
  for (const name of wanted) {
    if (!(name in params)) throw new Error(`Missing SQL parameter @${name}`);
    const v = params[name];
    if (v === undefined || v === null) out[name] = null;
    else if (v instanceof Date) out[name] = v.toISOString();
    else if (typeof v === 'boolean') out[name] = v ? 1 : 0;
    else out[name] = v;
  }
  return out;
}

function mapError(err: unknown): unknown {
  const msg = err instanceof Error ? err.message : String(err);
  if (/UNIQUE constraint failed/i.test(msg)) return new UniqueViolationError(msg, err);
  if (/FOREIGN KEY constraint failed/i.test(msg)) return new ForeignKeyViolationError(msg, err);
  return err;
}

function plain<T>(row: unknown): T {
  return { ...(row as object) } as T;
}

export function createSqliteDb(filename: string): Db {
  // Loaded lazily so the module is only required when SQLite is actually used.
  const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSyncType };
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const raw = new DatabaseSync(filename);
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const lock = new AsyncLock();
  const stmtCache = new Map<string, ReturnType<DatabaseSyncType['prepare']>>();
  const prepare = (sql: string) => {
    let s = stmtCache.get(sql);
    if (!s) {
      s = raw.prepare(sql);
      stmtCache.set(sql, s);
    }
    return s;
  };

  const exec = {
    all<T>(sql: string, params?: SqlParams): T[] {
      try {
        return prepare(sql).all(toSqliteParams(sql, params)).map((r) => plain<T>(r));
      } catch (e) {
        throw mapError(e);
      }
    },
    get<T>(sql: string, params?: SqlParams): T | undefined {
      try {
        const r = prepare(sql).get(toSqliteParams(sql, params));
        return r === undefined ? undefined : plain<T>(r);
      } catch (e) {
        throw mapError(e);
      }
    },
    run(sql: string, params?: SqlParams): { changes: number } {
      try {
        const r = prepare(sql).run(toSqliteParams(sql, params));
        return { changes: Number(r.changes) };
      } catch (e) {
        throw mapError(e);
      }
    },
  };

  const page = (limit: number, offset: number) =>
    `LIMIT ${Math.max(0, Math.trunc(limit))} OFFSET ${Math.max(0, Math.trunc(offset))}`;

  // Statement-level API used inside a transaction (lock already held).
  const txDb: Db = {
    dialect: 'sqlite',
    all: async (sql, params) => exec.all(sql, params),
    get: async (sql, params) => exec.get(sql, params),
    run: async (sql, params) => exec.run(sql, params),
    exec: async (script) => raw.exec(script),
    transaction: async (fn) => fn(txDb),
    page,
    close: async () => undefined,
  };

  const withLock = async <T>(fn: () => T | Promise<T>): Promise<T> => {
    const release = await lock.acquire();
    try {
      return await fn();
    } finally {
      release();
    }
  };

  return {
    dialect: 'sqlite',
    all: (sql, params) => withLock(() => exec.all(sql, params)),
    get: (sql, params) => withLock(() => exec.get(sql, params)),
    run: (sql, params) => withLock(() => exec.run(sql, params)),
    exec: (script) => withLock(() => raw.exec(script)),
    transaction: (fn) =>
      withLock(async () => {
        raw.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(txDb);
          raw.exec('COMMIT');
          return result;
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      }),
    page,
    close: async () => {
      stmtCache.clear();
      raw.close();
    },
  };
}
