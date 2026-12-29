import mysql, { type Pool, type PoolOptions } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';

declare global {
  // eslint-disable-next-line no-var
  var __kalakariTidbPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __kalakariAppSchemaReady: Promise<void> | undefined;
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
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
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
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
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

async function addColumnIfMissing(
  pool: Pool,
  existing: Set<string>,
  column: string,
  sql: string
): Promise<void> {
  if (existing.has(column)) return;
  try {
    await pool.query(sql);
  } catch (err) {
    // Ignore "duplicate column" (ER_DUP_FIELDNAME) races between instances.
    if ((err as { code?: string }).code !== 'ER_DUP_FIELDNAME') throw err;
  }
}

// Idempotently brings an existing database up to the current schema so deploying
// the code is enough — no manual SQL step required. Adds the newer ticket columns
// (cnic, persons), the extended event columns (poster, prices, publish status …)
// and the bookings table. Runs at most once per server process; call before
// queries that read/write those columns.
export function ensureAppSchema(pool: Pool): Promise<void> {
  if (!global.__kalakariAppSchemaReady) {
    global.__kalakariAppSchemaReady = (async () => {
      const [colRows] = await pool.query<RowDataPacket[]>(
        `SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('tickets', 'events')`
      );
      const columnsByTable = new Map<string, Set<string>>();
      for (const row of colRows) {
        const table = String(row.TABLE_NAME);
        const set = columnsByTable.get(table) || new Set<string>();
        set.add(String(row.COLUMN_NAME));
        columnsByTable.set(table, set);
      }

      const ticketCols = columnsByTable.get('tickets');
      if (ticketCols) {
        await addColumnIfMissing(
          pool,
          ticketCols,
          'cnic',
          "ALTER TABLE tickets ADD COLUMN cnic VARCHAR(20) NOT NULL DEFAULT ''"
        );
        await addColumnIfMissing(
          pool,
          ticketCols,
          'persons',
          'ALTER TABLE tickets ADD COLUMN persons INT NOT NULL DEFAULT 1'
        );
        await addColumnIfMissing(
          pool,
          ticketCols,
          'ticket_no',
          'ALTER TABLE tickets ADD COLUMN ticket_no INT NOT NULL DEFAULT 0'
        );
      }

      const eventCols = columnsByTable.get('events');
      if (eventCols) {
        await addColumnIfMissing(
          pool,
          eventCols,
          'event_time',
          "ALTER TABLE events ADD COLUMN event_time VARCHAR(20) NOT NULL DEFAULT ''"
        );
        await addColumnIfMissing(pool, eventCols, 'description', 'ALTER TABLE events ADD COLUMN description TEXT');
        await addColumnIfMissing(pool, eventCols, 'poster', 'ALTER TABLE events ADD COLUMN poster LONGTEXT');
        await addColumnIfMissing(pool, eventCols, 'price_tiers', 'ALTER TABLE events ADD COLUMN price_tiers TEXT');
        await addColumnIfMissing(
          pool,
          eventCols,
          'booking_deadline',
          'ALTER TABLE events ADD COLUMN booking_deadline DATE NULL DEFAULT NULL'
        );
        await addColumnIfMissing(
          pool,
          eventCols,
          'publish_status',
          "ALTER TABLE events ADD COLUMN publish_status ENUM('draft', 'published') NOT NULL DEFAULT 'draft'"
        );
        await addColumnIfMissing(pool, eventCols, 'payment_details', 'ALTER TABLE events ADD COLUMN payment_details TEXT');
        await addColumnIfMissing(pool, eventCols, 'ticket_design', 'ALTER TABLE events ADD COLUMN ticket_design LONGTEXT');
      }

      await pool.query(
        `CREATE TABLE IF NOT EXISTS bookings (
          id VARCHAR(36) PRIMARY KEY,
          event_id VARCHAR(36) NOT NULL,
          guest_name VARCHAR(255) NOT NULL,
          contact VARCHAR(255) NOT NULL DEFAULT '',
          cnic VARCHAR(20) NOT NULL DEFAULT '',
          persons INT NOT NULL DEFAULT 1,
          price_tier VARCHAR(120) NOT NULL DEFAULT '',
          amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
          payment_reference VARCHAR(255) NOT NULL DEFAULT '',
          payment_proof LONGTEXT,
          status ENUM('payment_pending','under_verification','payment_approved','ticket_issued','rejected') NOT NULL DEFAULT 'payment_pending',
          ticket_id VARCHAR(36) NULL DEFAULT NULL,
          review_note VARCHAR(255) NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          CONSTRAINT fk_bookings_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
        )`
      );
    })().catch((err) => {
      global.__kalakariAppSchemaReady = undefined;
      throw err;
    });
  }
  return global.__kalakariAppSchemaReady;
}
