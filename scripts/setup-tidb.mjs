import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function getConnectionConfig() {
  const sslDisabled =
    process.env.TIDB_SSL?.toLowerCase() === 'false' ||
    process.env.TIDB_SSL === '0';
  const ssl = sslDisabled ? undefined : { minVersion: 'TLSv1.2', rejectUnauthorized: true };

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    const database = parsed.pathname.replace(/^\//, '') || 'kalakari';
    return {
      database,
      config: {
        host: parsed.hostname,
        port: Number(parsed.port || 4000),
        user: decodeURIComponent(parsed.username),
        password: decodeURIComponent(parsed.password),
        ssl,
        multipleStatements: true,
      },
    };
  }

  if (!process.env.TIDB_HOST || !process.env.TIDB_USER || !process.env.TIDB_DATABASE) {
    console.error('Set DATABASE_URL or TIDB_HOST / TIDB_USER / TIDB_PASSWORD / TIDB_DATABASE in .env.local first.');
    process.exit(1);
  }

  const database = process.env.TIDB_DATABASE.trim();
  return {
    database,
    config: {
      host: process.env.TIDB_HOST.trim(),
      port: Number(process.env.TIDB_PORT || 4000),
      user: process.env.TIDB_USER.trim(),
      password: process.env.TIDB_PASSWORD || '',
      ssl,
      multipleStatements: true,
    },
  };
}

const [, , adminEmail, adminPassword, adminName = 'Admin'] = process.argv;

const schemaPath = path.join(process.cwd(), 'tidb', 'schema.sql');
const schemaSql = fs.readFileSync(schemaPath, 'utf8');
const { database, config } = getConnectionConfig();

const safeDbName = database.replace(/[^a-zA-Z0-9_]/g, '');
if (!safeDbName || safeDbName !== database) {
  console.error(`Invalid database name: ${database}`);
  process.exit(1);
}

const conn = await mysql.createConnection(config);
try {
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${safeDbName}\``);
  await conn.query(`USE \`${safeDbName}\``);
  await conn.query(schemaSql);
  console.log(`TiDB database "${safeDbName}" and tables created/verified successfully.`);

  if (adminEmail && adminPassword) {
    const id = crypto.randomUUID();
    const passwordHash = hashPassword(adminPassword);
    await conn.execute(
      `INSERT INTO users (id, email, password_hash, full_name, role, active)
       VALUES (?, ?, ?, ?, 'admin', TRUE)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), full_name = VALUES(full_name), role = 'admin', active = TRUE`,
      [id, adminEmail.trim().toLowerCase(), passwordHash, adminName]
    );
    console.log(`Admin user ready: ${adminEmail}`);
  } else {
    console.log('Tip: pass email and password to create your first admin user:');
    console.log('  npm run setup-tidb -- you@example.com "YourStrongPassword" "Your Name"');
  }
} finally {
  await conn.end();
}
