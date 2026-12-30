import crypto from 'crypto';
import mysql from 'mysql2/promise';

const c = await mysql.createConnection({
  host: process.env.TIDB_HOST,
  port: Number(process.env.TIDB_PORT || 4000),
  user: process.env.TIDB_USER,
  password: process.env.TIDB_PASSWORD,
  database: process.env.TIDB_DATABASE,
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
});

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

try {
  console.log('1. Deleting all old tickets...');
  await c.execute('DELETE FROM tickets');
  console.log('   All tickets deleted.');

  console.log('2. Resetting admin login...');
  const adminEmail = 'kalakari@kalakari.com';
  const adminPass = 'Kalakari@2026';
  await c.execute(
    `INSERT INTO users (id, email, password_hash, full_name, role, active)
     VALUES (?, ?, ?, ?, 'admin', TRUE)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), full_name = VALUES(full_name), role = 'admin', active = TRUE`,
    [crypto.randomUUID(), adminEmail, hashPassword(adminPass), 'Kalakari Admin']
  );
  console.log(`   Admin: ${adminEmail} / ${adminPass}`);

  console.log('3. Creating scanner login...');
  const scannerEmail = 'scanner@kalakari.com';
  const scannerPass = 'Scan@2026';
  await c.execute(
    `INSERT INTO users (id, email, password_hash, full_name, role, active)
     VALUES (?, ?, ?, ?, 'scanner', TRUE)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), full_name = VALUES(full_name), role = 'scanner', active = TRUE`,
    [crypto.randomUUID(), scannerEmail, hashPassword(scannerPass), 'Kalakari Scanner']
  );
  console.log(`   Scanner: ${scannerEmail} / ${scannerPass}`);

  console.log('4. Removing extra users (keeping only admin + scanner)...');
  await c.execute(
    `DELETE FROM users WHERE email NOT IN (?, ?)`,
    [adminEmail, scannerEmail]
  );
  console.log('   Done.');

  console.log('\nFinal users:');
  const [users] = await c.query('SELECT email, full_name, role, active FROM users');
  users.forEach((u) => console.log(`   ${u.email} (${u.role}) active=${u.active}`));

  console.log('\nTicket count:', (await c.query('SELECT COUNT(*) AS n FROM tickets'))[0][0].n);
} finally {
  await c.end();
}
