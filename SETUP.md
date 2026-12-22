# KALAKARI (TiDB)

1. Create a **TiDB Cloud Serverless** cluster (or use a local TiDB server).
2. Copy `.env.example` to `.env.local` and fill in either `DATABASE_URL` **or** `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE`, plus a random `SESSION_SECRET`.
3. Verify your keys:
   `npm run check-keys`
4. Create the tables and your first admin user in one command:
   `npm run setup-tidb -- you@example.com "YourStrongPassword" "Your Name"`
   *(Or run `tidb/schema.sql` directly in the TiDB Cloud SQL Editor.)*
5. Start the app:
   `npm run dev`
6. Check database connectivity anytime at `http://localhost:3001/api/health`.

Note:
- When `.env.local` is empty, the app runs in **demo mode** using browser `localStorage`.
- Camera QR scanning requires HTTPS (or `localhost`).
