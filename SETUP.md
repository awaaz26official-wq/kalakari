# KALAKARI (TiDB)

Ticketing + event booking app (Next.js 15). Two roles: **admin** and **scanner**.

- Admin: create events, generate tickets, verify payments, manage logins.
- Scanner: scan/verify tickets at the gate.
- Public: `/events` — browse published events and book with a payment screenshot.

---

## 1. Local setup

1. Create a **TiDB Cloud Serverless** cluster (or use a local TiDB server).
2. Copy `.env.example` to `.env.local` and fill in either `DATABASE_URL` **or** `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE`, plus a random `SESSION_SECRET`.
3. Verify your keys:
   `npm run check-keys`
4. Create the tables and your first admin user in one command:
   `npm run setup-tidb -- you@example.com "YourStrongPassword" "Your Name"`
   *(Or run `tidb/schema.sql` directly in the TiDB Cloud SQL Editor.)*
5. Start the app:
   `npm run dev`
6. Check database connectivity anytime at `http://localhost:3000/api/health`.

Note:
- When `.env.local` is empty, the app runs in **demo mode** using browser `localStorage`.
- Camera QR scanning requires HTTPS (or `localhost`).

---

## 2. Logins

| Panel    | URL              | Who can sign in        |
| -------- | ---------------- | ---------------------- |
| Admin    | `/admin/login`   | role = `admin`         |
| Scanner  | `/scanner/login` | role = `scanner`       |
| Public   | `/events`        | anyone (no login)      |

The landing page `/` lets you pick the admin or scanner login.

---

## 3. Tickets

- Tickets are created by an **admin** only — either from **Admin → Generate ticket**
  (`/admin/tickets`) or by approving a booking in the payment queue.
- Each ticket gets a **sequential number per event** (`Ticket #1`, `#2`, `#3` …) so you
  can tell at a glance how many tickets have been issued for an event.
- Generated tickets are `approved` immediately and scannable by the scanner.

---

## 4. Updating the schema on TiDB

The app **self-heals its schema** on first query after a deploy — `lib/tidb.ts`
(`ensureAppSchema`) adds any missing columns automatically. So for normal updates you
just deploy the new code and the new columns (`ticket_no`, etc.) appear on their own.

If you prefer to update TiDB manually (or the automatic step is blocked), open the
**TiDB Cloud → SQL Editor** and run:

```sql
-- Add the sequential ticket number column (safe to run once)
ALTER TABLE tickets ADD COLUMN ticket_no INT NOT NULL DEFAULT 0;
```

Notes:
- The new `ticket_no` is per event. Tickets created **before** this update keep
  `ticket_no = 0`; new tickets start from 1.
- Deleting an event also deletes its tickets/staff/bookings (the foreign keys use
  `ON DELETE CASCADE`).

---

## 5. Publish to GitHub (first time)

```bash
# from the project folder
git init
git add .
git commit -m "KALAKARI: admin/scanner logins, ticket generation, theme"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

`.env.local` is git-ignored, so your secrets are never pushed. Use `.env.example`
as the template for anyone cloning the repo.

## 6. Push future updates to GitHub

```bash
git add .
git commit -m "Describe what you changed"
git push
```

---

## 7. Go live on Vercel

### First deploy
1. Push the project to GitHub (section 5).
2. Go to **vercel.com → Add New → Project** and import the GitHub repo.
3. Framework preset: **Next.js** (auto-detected). Leave build settings as default.
4. Add **Environment Variables** (Project → Settings → Environment Variables) — same
   values as `.env.local`:
   - `DATABASE_URL` *(or `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE`)*
   - `SESSION_SECRET`
5. Click **Deploy**. Vercel gives you a live URL like `https://kalakari.vercel.app`.
6. Run the setup once against the same TiDB (locally with `npm run setup-tidb ...`, or
   run `tidb/schema.sql` in the TiDB SQL Editor) so tables/admin exist.

### Update the live site later
- **Fastest:** just `git push` to the connected repo — Vercel auto-builds and redeploys.
- **From CLI:** `npx vercel --prod`
- **From dashboard:** Vercel → your project → **Deployments** → redeploy the latest, or
  push a new commit.
- If you add/change an environment variable, update it in **Settings → Environment
  Variables** and then **Redeploy** (env changes only apply to new deployments).

---

## 8. Quick reference

| Task                         | Command / place                                  |
| ---------------------------- | ------------------------------------------------ |
| Run locally                  | `npm run dev`                                    |
| Production build check       | `npm run build`                                  |
| Verify DB keys               | `npm run check-keys`                             |
| Create tables + first admin  | `npm run setup-tidb -- email pass "Name"`        |
| Health check (local)         | `http://localhost:3000/api/health`               |
| Health check (live)          | `https://<your-domain>/api/health`               |
