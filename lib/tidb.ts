import mysql, { type Pool, type PoolOptions } from 'mysql2/promise';

declare global {
  // eslint-disable-next-line no-var
  var __kalakariTidbPool: Pool | undefined;
}

export function isTidbConfigured(): boolean {
  if (process.env.DATABASE_URL?.trim()) return true;
  return Boolean(
    process.env.TIDB_HOST?.trim() &&
      process.env.TIDB_USER?.trim() &&
      process.env.TIDB_PASSWORD !== undefined &&
      process.env.TIDB_DATABASE?.trim()
  );
}

function buildPoolOptions(): PoolOptions {
  const sslDisabled =
    process.env.TIDB_SSL?.toLowerCase() === 'false' ||
    process.env.TIDB_SSL === '0';

  const ssl = sslDisabled
    ? undefined
    : {
        minVersion: 'TLSv1.2' as const,
        rejectUnauthorized: true,
      };

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 4000),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, '') || 'test',
      ssl,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      dateStrings: true,
    };
  }

  return {
    host: process.env.TIDB_HOST?.trim(),
    port: Number(process.env.TIDB_PORT || 4000),
    user: process.env.TIDB_USER?.trim(),
    password: process.env.TIDB_PASSWORD || '',
    database: process.env.TIDB_DATABASE?.trim() || 'kalakari',
    ssl,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    dateStrings: true,
  };
}

export function getTidbPool(): Pool {
  if (!isTidbConfigured()) {
    throw new Error('TiDB is not configured. Set DATABASE_URL or TIDB_* variables in .env.local.');
  }

  if (!global.__kalakariTidbPool) {
    global.__kalakariTidbPool = mysql.createPool(buildPoolOptions());
  }

  return global.__kalakariTidbPool;
}
