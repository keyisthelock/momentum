/**
 * Centralised, validated configuration. Every environment variable the backend reads
 * is declared here (and listed in /.env.example). Secrets never leave the server.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Repository root (works from src/ under tsx and from dist/ after build). */
export const repoRoot = path.resolve(here, '..', '..', '..');

export type DbDriver = 'sqlite' | 'mssql';
export type StorageDriver = 'local' | 'azure-blob';
export type SqlAuth = 'managed-identity' | 'sql-password' | 'default';

export interface AppConfig {
  nodeEnv: 'development' | 'production' | 'test';
  isProduction: boolean;
  appMode: 'local' | 'azure';
  demoMode: boolean;
  port: number;
  publicAppUrl: string;
  corsOrigins: string[];
  trustProxy: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  db: {
    driver: DbDriver;
    sqlitePath: string;
    migrationsDir: string;
    mssql: {
      server: string;
      database: string;
      auth: SqlAuth;
      user?: string;
      password?: string;
      managedIdentityClientId?: string;
    };
  };
  session: { ttlHours: number; cookieSecure: boolean; cookieName: string; csrfCookieName: string };
  storage: {
    driver: StorageDriver;
    localDir: string;
    accountUrl?: string;
    connectionString?: string;
    container: string;
  };
  keyVaultUrl?: string;
  appInsightsConnectionString?: string;
  entra?: { clientId: string; tenantId: string; clientSecret: string; redirectUri: string };
  openai?: { endpoint: string; apiKey: string; deployment: string; apiVersion: string };
  jobs: { apiKey?: string; inProcessScheduler: boolean };
}

function str(name: string, fallback?: string): string {
  const v = process.env[name];
  if (v === undefined || v === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing required environment variable ${name}`);
  }
  return v;
}
function opt(name: string): string | undefined {
  const v = process.env[name];
  return v === undefined || v.trim() === '' ? undefined : v.trim();
}
function bool(name: string, fallback: boolean): boolean {
  const v = opt(name);
  if (v === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}
function int(name: string, fallback: number): number {
  const v = opt(name);
  if (v === undefined) return fallback;
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) throw new Error(`Environment variable ${name} must be an integer`);
  return n;
}
function oneOf<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const v = (opt(name) ?? fallback) as T;
  if (!allowed.includes(v)) throw new Error(`${name} must be one of: ${allowed.join(', ')}`);
  return v;
}

let dotEnvLoaded = false;
/** Loads backend/.env (local development) with Node's built-in parser. Real env vars win. */
export function loadDotEnv() {
  if (dotEnvLoaded) return;
  dotEnvLoaded = true;
  const file = path.join(repoRoot, 'backend', '.env');
  if (process.env.NODE_ENV !== 'test' && fs.existsSync(file)) process.loadEnvFile(file);
}

export function loadConfig(): AppConfig {
  loadDotEnv();
  const nodeEnv = oneOf('NODE_ENV', ['development', 'production', 'test'] as const, 'development');
  const isProduction = nodeEnv === 'production';
  const appMode = oneOf('APP_MODE', ['local', 'azure'] as const, 'local');
  const driver = oneOf('DB_DRIVER', ['sqlite', 'mssql'] as const, appMode === 'azure' ? 'mssql' : 'sqlite');
  const publicAppUrl = str('PUBLIC_APP_URL', 'http://localhost:5173').replace(/\/$/, '');

  const entraClientId = opt('ENTRA_CLIENT_ID');
  const openaiEndpoint = opt('AZURE_OPENAI_ENDPOINT');

  const config: AppConfig = {
    nodeEnv,
    isProduction,
    appMode,
    demoMode: bool('DEMO_MODE', !isProduction),
    port: int('PORT', 4000),
    publicAppUrl,
    corsOrigins: (opt('CORS_ORIGINS') ?? publicAppUrl).split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: int('TRUST_PROXY', isProduction ? 1 : 0),
    logLevel: oneOf('LOG_LEVEL', ['debug', 'info', 'warn', 'error'] as const, isProduction ? 'info' : 'debug'),
    db: {
      driver,
      sqlitePath: path.resolve(repoRoot, 'backend', opt('SQLITE_PATH') ?? './data/momentum.db'),
      migrationsDir: path.resolve(repoRoot, opt('MIGRATIONS_DIR') ?? 'database/migrations'),
      mssql: {
        server: opt('AZURE_SQL_SERVER') ?? '',
        database: opt('AZURE_SQL_DATABASE') ?? '',
        auth: oneOf('AZURE_SQL_AUTH', ['managed-identity', 'sql-password', 'default'] as const, 'managed-identity'),
        user: opt('AZURE_SQL_USER'),
        password: opt('AZURE_SQL_PASSWORD'),
        managedIdentityClientId: opt('AZURE_SQL_MANAGED_IDENTITY_CLIENT_ID'),
      },
    },
    session: {
      ttlHours: int('SESSION_TTL_HOURS', 168),
      cookieSecure: bool('COOKIE_SECURE', isProduction),
      cookieName: isProduction ? '__Host-momentum_session' : 'momentum_session',
      csrfCookieName: isProduction ? '__Host-momentum_csrf' : 'momentum_csrf',
    },
    storage: {
      driver: oneOf('STORAGE_DRIVER', ['local', 'azure-blob'] as const, appMode === 'azure' ? 'azure-blob' : 'local'),
      localDir: path.resolve(repoRoot, 'backend', opt('LOCAL_UPLOAD_DIR') ?? './uploads'),
      accountUrl: opt('AZURE_STORAGE_ACCOUNT_URL'),
      connectionString: opt('AZURE_STORAGE_CONNECTION_STRING'),
      container: opt('AZURE_STORAGE_CONTAINER') ?? 'avatars',
    },
    keyVaultUrl: opt('KEY_VAULT_URL'),
    appInsightsConnectionString: opt('APPLICATIONINSIGHTS_CONNECTION_STRING'),
    entra: entraClientId
      ? {
          clientId: entraClientId,
          tenantId: str('ENTRA_TENANT_ID', 'common'),
          clientSecret: str('ENTRA_CLIENT_SECRET'),
          redirectUri: str('ENTRA_REDIRECT_URI', `${publicAppUrl}/api/auth/microsoft/callback`),
        }
      : undefined,
    openai: openaiEndpoint
      ? {
          endpoint: openaiEndpoint.replace(/\/$/, ''),
          apiKey: str('AZURE_OPENAI_API_KEY'),
          deployment: str('AZURE_OPENAI_DEPLOYMENT'),
          apiVersion: str('AZURE_OPENAI_API_VERSION', '2024-10-21'),
        }
      : undefined,
    jobs: {
      apiKey: opt('JOBS_API_KEY'),
      inProcessScheduler: bool('IN_PROCESS_SCHEDULER', appMode === 'local'),
    },
  };

  if (config.db.driver === 'mssql' && (!config.db.mssql.server || !config.db.mssql.database)) {
    throw new Error('DB_DRIVER=mssql requires AZURE_SQL_SERVER and AZURE_SQL_DATABASE');
  }
  if (config.db.mssql.auth === 'sql-password' && config.db.driver === 'mssql' && (!config.db.mssql.user || !config.db.mssql.password)) {
    throw new Error('AZURE_SQL_AUTH=sql-password requires AZURE_SQL_USER and AZURE_SQL_PASSWORD');
  }
  if (config.storage.driver === 'azure-blob' && !config.storage.accountUrl && !config.storage.connectionString) {
    throw new Error('STORAGE_DRIVER=azure-blob requires AZURE_STORAGE_ACCOUNT_URL (managed identity) or AZURE_STORAGE_CONNECTION_STRING');
  }
  if (isProduction && config.demoMode) {
    // Allowed (for showcase deployments) but loudly flagged.
    console.warn('[config] DEMO_MODE is enabled in production. The demo account is publicly accessible.');
  }
  return config;
}
