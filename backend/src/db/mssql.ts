/**
 * Azure SQL Database adapter (the `mssql` / tedious driver).
 *
 * Authentication options:
 *  - managed-identity: passwordless. App Service's Managed Identity obtains an Entra ID
 *    token for Azure SQL. This is the production default — no database password exists.
 *  - default: DefaultAzureCredential (uses your `az login` session locally).
 *  - sql-password: SQL authentication, for local SQL Server containers only.
 */
import type * as MssqlNs from 'mssql';
import type { AppConfig } from '../config/env.js';
import { type Db, type SqlParams, ForeignKeyViolationError, UniqueViolationError, referencedParams } from './types.js';

type Mssql = typeof MssqlNs;

function mapError(err: unknown): unknown {
  const n = (err as { number?: number }).number;
  const msg = err instanceof Error ? err.message : String(err);
  if (n === 2627 || n === 2601) return new UniqueViolationError(msg, err);
  if (n === 547) return new ForeignKeyViolationError(msg, err);
  return err;
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

export async function createMssqlDb(cfg: AppConfig['db']['mssql']): Promise<Db> {
  const mod = (await import('mssql')) as unknown as { default?: Mssql } & Mssql;
  const sql: Mssql = mod.default ?? mod;

  const base: MssqlNs.config = {
    server: cfg.server,
    database: cfg.database,
    options: { encrypt: true, trustServerCertificate: cfg.auth === 'sql-password' && /localhost|127\.0\.0\.1/.test(cfg.server), useUTC: true },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30_000 },
  };
  let config: MssqlNs.config;
  if (cfg.auth === 'sql-password') {
    config = { ...base, user: cfg.user, password: cfg.password };
  } else if (cfg.auth === 'managed-identity') {
    config = {
      ...base,
      authentication: {
        type: 'azure-active-directory-msi-app-service',
        options: cfg.managedIdentityClientId ? { clientId: cfg.managedIdentityClientId } : {},
      },
    } as MssqlNs.config;
  } else {
    config = { ...base, authentication: { type: 'azure-active-directory-default', options: {} } } as MssqlNs.config;
  }

  const pool = await new sql.ConnectionPool(config).connect();

  const bind = (req: MssqlNs.Request, text: string, params: SqlParams = {}) => {
    for (const name of referencedParams(text)) {
      if (!(name in params)) throw new Error(`Missing SQL parameter @${name}`);
      const v = params[name];
      if (v === undefined || v === null) req.input(name, null);
      else if (v instanceof Date) req.input(name, sql.DateTime2(3), v);
      else if (typeof v === 'boolean') req.input(name, sql.Bit, v);
      else if (typeof v === 'number') req.input(name, Number.isInteger(v) ? sql.Int : sql.Float, v);
      else req.input(name, sql.NVarChar(sql.MAX), v);
    }
    return req;
  };

  const normalise = <T>(result: MssqlNs.IResult<Record<string, unknown>>): T[] => {
    const rs = result.recordset;
    if (!rs) return [];
    const cols = rs.columns as unknown as Record<string, { type: unknown }>;
    const dateCols = new Set<string>();
    const bitCols = new Set<string>();
    for (const [name, meta] of Object.entries(cols)) {
      if (meta.type === sql.Date) dateCols.add(name);
      if (meta.type === sql.Bit) bitCols.add(name);
    }
    return rs.map((row) => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (v instanceof Date) {
          out[k] = dateCols.has(k)
            ? `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
            : v.toISOString();
        } else if (bitCols.has(k) || typeof v === 'boolean') {
          out[k] = v ? 1 : 0;
        } else {
          out[k] = v;
        }
      }
      return out as T;
    });
  };

  const make = (newRequest: () => MssqlNs.Request, inTx: boolean): Db => {
    const self: Db = {
      dialect: 'mssql',
      async all<T>(text: string, params?: SqlParams) {
        try {
          return normalise<T>(await bind(newRequest(), text, params).query(text));
        } catch (e) {
          throw mapError(e);
        }
      },
      async get<T>(text: string, params?: SqlParams) {
        return (await self.all<T>(text, params))[0];
      },
      async run(text, params) {
        try {
          const r = await bind(newRequest(), text, params).query(text);
          return { changes: r.rowsAffected.reduce((a, b) => a + b, 0) };
        } catch (e) {
          throw mapError(e);
        }
      },
      async exec(script) {
        await newRequest().batch(script);
      },
      async transaction<T>(fn: (tx: Db) => Promise<T>) {
        if (inTx) return fn(self);
        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
          const result = await fn(make(() => new sql.Request(tx), true));
          await tx.commit();
          return result;
        } catch (e) {
          try {
            await tx.rollback();
          } catch {
            /* the transaction may already be aborted by the server */
          }
          throw e;
        }
      },
      page: (limit, offset) =>
        `OFFSET ${Math.max(0, Math.trunc(offset))} ROWS FETCH NEXT ${Math.max(0, Math.trunc(limit))} ROWS ONLY`,
      close: async () => {
        await pool.close();
      },
    };
    return self;
  };

  return make(() => pool.request(), false);
}
