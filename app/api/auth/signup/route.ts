import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { hashPassword, SESSION_COOKIE, signSessionToken } from '@/lib/auth';
import type { Role } from '@/lib/store';

export const runtime = 'nodejs';

interface CountRow extends RowDataPacket {
  cnt: number;
}

interface ExistingRow extends RowDataPacket {
  id: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      full_name?: string;
    };
    const email = body.email?.trim().toLowerCase() || '';
    const password = body.password || '';
    const full_name = body.full_name?.trim() || email.split('@')[0] || 'User';

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    if (!isTidbConfigured()) {
      return NextResponse.json({
        mode: 'demo',
        user: { id: 'demo-admin', email, full_name, role: 'admin' as Role },
      });
    }

    const pool = getTidbPool();
    const [existing] = await pool.execute<ExistingRow[]>(
      'SELECT id FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Try signing in.' },
        { status: 409 }
      );
    }

    // First registered user becomes admin automatically; subsequent users default to scanner
    const [countRows] = await pool.query<CountRow[]>('SELECT COUNT(*) AS cnt FROM users');
    const isFirstUser = Number(countRows[0]?.cnt || 0) === 0;
    const role: Role = isFirstUser ? 'admin' : 'scanner';

    const id = crypto.randomUUID();
    const passwordHash = hashPassword(password);

    await pool.execute(
      `INSERT INTO users (id, email, password_hash, full_name, role, active)
       VALUES (?, ?, ?, ?, ?, TRUE)`,
      [id, email, passwordHash, full_name, role]
    );

    const sessionUser = { id, email, full_name, role };
    const token = signSessionToken(sessionUser);
    const res = NextResponse.json({ mode: 'tidb', user: sessionUser }, { status: 201 });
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
      { error: err instanceof Error ? err.message : 'Unable to create account.' },
      { status: 500 }
    );
  }
}
