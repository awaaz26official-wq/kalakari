const databaseUrl = process.env.DATABASE_URL?.trim();
const host = process.env.TIDB_HOST?.trim();
const port = process.env.TIDB_PORT?.trim() || '4000';
const user = process.env.TIDB_USER?.trim();
const password = process.env.TIDB_PASSWORD;
const database = process.env.TIDB_DATABASE?.trim();
const sessionSecret = process.env.SESSION_SECRET?.trim();

if (databaseUrl) {
  console.log('TiDB connection string is configured:');
  const safe = databaseUrl.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@');
  console.log(`- DATABASE_URL: ${safe}`);
} else {
  const missing = [];
  if (!host) missing.push('TIDB_HOST');
  if (!user) missing.push('TIDB_USER');
  if (password === undefined || password === '') missing.push('TIDB_PASSWORD');
  if (!database) missing.push('TIDB_DATABASE');

  if (missing.length > 0) {
    console.error(
      `Missing TiDB variable(s) in .env.local. Set DATABASE_URL or all of: ${missing.join(', ')}`
    );
    process.exit(1);
  }

  console.log('TiDB environment variables are configured:');
  console.log(`- TIDB_HOST: ${host}:${port}`);
  console.log(`- TIDB_USER: ${user}`);
  console.log(`- TIDB_DATABASE: ${database}`);
  console.log(`- TIDB_SSL: ${process.env.TIDB_SSL || 'true (default)'}`);
}

if (!sessionSecret) {
  console.warn('Warning: SESSION_SECRET is empty (recommended before deploying to production).');
}
