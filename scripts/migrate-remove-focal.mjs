import mysql from 'mysql2/promise';

const c = await mysql.createConnection({
  host: process.env.TIDB_HOST,
  port: Number(process.env.TIDB_PORT || 4000),
  user: process.env.TIDB_USER,
  password: process.env.TIDB_PASSWORD,
  database: process.env.TIDB_DATABASE,
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
});

try {
  // Move any existing focal assignments to scanner before removing the role.
  const [focalStaff] = await c.query("SELECT COUNT(*) AS n FROM event_staff WHERE role = 'focal'");
  console.log(`Focal rows in event_staff: ${focalStaff[0].n}`);
  if (focalStaff[0].n > 0) {
    await c.execute("UPDATE event_staff SET role = 'scanner' WHERE role = 'focal'");
    console.log('  migrated focal -> scanner.');
  }

  console.log('Updating event_staff.role enum (remove focal)...');
  await c.execute("ALTER TABLE event_staff MODIFY COLUMN role ENUM('admin','scanner') NOT NULL");
  console.log('  done.');

  console.log('Verifying users.role:');
  const [ucols] = await c.query("SHOW COLUMNS FROM users LIKE 'role'");
  console.log(' ', ucols[0].Type);

  console.log('Verifying event_staff.role:');
  const [scols] = await c.query("SHOW COLUMNS FROM event_staff LIKE 'role'");
  console.log(' ', scols[0].Type);
} finally {
  await c.end();
}
