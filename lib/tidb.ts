import mysql, { type Pool, type PoolOptions } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';

declare global {
  // eslint-disable-next-line no-var
  var __kalakariTidbPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __kalakariTicketsSchemaReady: Promise<void> | undefined;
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

// Idempotently adds the newer ticket columns (cnic, persons) to an existing
// database so deploying the code is enough — no manual SQL step required.
// Runs at most once per server process; call before queries that use the columns.
export function ensureTicketsSchema(pool: Pool): Promise<void> {
  if (!global.__kalakariTicketsSchemaReady) {
    global.__kalakariTicketsSchemaReady = (async () => {
      const [cols] = await pool.query<RowDataPacket[]>(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets'`
      );
      const existing = new Set(cols.map((c) => String(c.COLUMN_NAME)));
      const addColumn = async (sql: string) => {
        try {
          await pool.query(sql);
        } catch (err) {
          // Ignore "duplicate column" (ER_DUP_FIELDNAME) races between instances.
          if ((err as { code?: string }).code !== 'ER_DUP_FIELDNAME') throw err;
        }
      };
      if (!existing.has('cnic')) {
        await addColumn("ALTER TABLE tickets ADD COLUMN cnic VARCHAR(20) NOT NULL DEFAULT ''");
      }
      if (!existing.has('persons')) {
        await addColumn('ALTER TABLE tickets ADD COLUMN persons INT NOT NULL DEFAULT 1');
      }
    })().catch((err) => {
      global.__kalakariTicketsSchemaReady = undefined;
      throw err;
    });
  }
  return global.__kalakariTicketsSchemaReady;
}
