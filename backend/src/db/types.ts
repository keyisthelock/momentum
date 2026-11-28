export type SqlParam = string | number | boolean | null | undefined | Date;
export type SqlParams = Record<string, SqlParam>;

/**
 * A minimal, dialect-neutral database interface. Repositories write portable SQL with
 * named `@parameters` (always parameterised — never string-concatenated user input).
 *
 * Normalisation guarantees, identical for SQLite and Azure SQL:
 *  - DATE columns are returned as 'YYYY-MM-DD' strings
 *  - DATETIME columns are returned as ISO-8601 UTC strings
 *  - BIT / boolean columns are returned as 0 | 1
 *  - DECIMAL columns are returned as numbers
 */
export interface Db {
  readonly dialect: 'sqlite' | 'mssql';
  all<T = Record<string, unknown>>(sql: string, params?: SqlParams): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: SqlParams): Promise<T | undefined>;
  run(sql: string, params?: SqlParams): Promise<{ changes: number }>;
  /** Executes a multi-statement script (migrations only — never with user input). */
  exec(script: string): Promise<void>;
  /** Runs `fn` atomically. Nested calls join the outer transaction. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  /** Pagination clause; the query must already contain ORDER BY. */
  page(limit: number, offset: number): string;
  close(): Promise<void>;
}

export class UniqueViolationError extends Error {
  constructor(message: string, override readonly cause?: unknown) {
    super(message);
    this.name = 'UniqueViolationError';
  }
}

export class ForeignKeyViolationError extends Error {
  constructor(message: string, override readonly cause?: unknown) {
    super(message);
    this.name = 'ForeignKeyViolationError';
  }
}

/** Names of all @parameters referenced in a SQL string. */
export function referencedParams(sql: string): Set<string> {
  const names = new Set<string>();
  // Ignore '…' string literals and -- comments so e.g. 'a@b.com' is not a parameter.
  const code = sql.replace(/'(?:[^']|'')*'/g, "''").replace(/--[^\n]*/g, '');
  for (const m of code.matchAll(/@([A-Za-z_][A-Za-z0-9_]*)/g)) names.add(m[1]!);
  return names;
}

/** Builds `@p0, @p1, ...` for IN-lists while keeping everything parameterised. */
export function inList(prefix: string, values: readonly (string | number)[]): { sql: string; params: SqlParams } {
  if (values.length === 0) return { sql: 'NULL', params: {} };
  const params: SqlParams = {};
  const names = values.map((v, i) => {
    const key = `${prefix}${i}`;
    params[key] = v;
    return `@${key}`;
  });
  return { sql: names.join(', '), params };
}
