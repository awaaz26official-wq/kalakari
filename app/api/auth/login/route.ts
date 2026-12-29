import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import type { Pool } from 'mysql2/promise';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { hashPassword, SESSION_COOKIE, signSessionToken, verifyPassword } from '@/lib/auth';
import type { Role } from '@/lib/store';

export const runtime = 'nodejs';

// Built-in project accounts, seeded as real rows so these credentials always work.
const DEFAULT_USERS: { email: string; password: string; name: string; role: Role }[] = [
  { email: 'kalakari@kalakari.com', password: 'kalakari', name: 'Kalakari Admin', role: 'admin' },
  { email: 'focal@kalakari.com', password: 'kalakari', name: 'Kalakari Focal', role: 'focal' },
  { email: 'scanner@kalakari.com', password: 'kalakari', name: 'Kalakari Scanner', role: 'scanner' },
];

async function ensureDefaultUser(
  pool: Pool,
  account: (typeof DEFAULT_USERS)[number]
): Promise<void> {
  await pool.execute(
    `INSERT INTO users (id, email, password_hash, full_name, role, active)
     VALUES (?, ?, ?, ?, ?, TRUE)
     ON DUPLICATE KEY UPDATE
       password_hash = VALUES(password_hash),
       full_name = VALUES(full_name),
       role = VALUES(role),
       active = TRUE`,
    [crypto.randomUUID(), account.email, hashPassword(account.password), account.name, account.role]
  );
}

interface UserRow extends RowDataPacket {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: Role;
  active: number;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      panel?: 'admin' | 'scanner';
    };
    const email = body.email?.trim().toLowerCase() || '';
    const password = body.password || '';
    const panel = body.panel === 'scanner' ? 'scanner' : body.panel === 'admin' ? 'admin' : null;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    if (!isTidbConfigured()) {
      return NextResponse.json({
        mode: 'demo',
        user: {
          id: `demo-${panel || 'admin'}`,
          email,
          full_name: panel === 'scanner' ? 'Demo Scanner' : 'Demo Admin',
          role: (panel === 'scanner' ? 'scanner' : 'admin') as Role,
        },
      });
    }

    const pool = getTidbPool();

    // Ensure the built-in project accounts always exist with their known password.
    const account = DEFAULT_USERS.find((u) => u.email === email);
    if (account) {
      await ensureDefaultUser(pool, account);
    }

    const [rows] = await pool.execute<UserRow[]>(
      'SELECT id, email, password_hash, full_name, role, active FROM users WHERE email = ? LIMIT 1',
      [email]
    );

    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    if (!user.active) {
      return NextResponse.json({ error: 'Your account is inactive.' }, { status: 403 });
    }

    // Each login page only accepts its own role.
    if (panel && user.role !== panel) {
      return NextResponse.json(
        {
          error:
            panel === 'admin'
              ? 'This account is not an admin. Please use the scanner login.'
              : 'This account is not a scanner. Please use the admin login.',
        },
        { status: 403 }
      );
    }

    const sessionUser = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
    };

    const token = signSessionToken(sessionUser);
    const res = NextResponse.json({ mode: 'tidb', user: sessionUser });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to sign in.' },
      { status: 500 }
    );
  }
}
