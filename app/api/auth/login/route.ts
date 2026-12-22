import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { SESSION_COOKIE, signSessionToken, verifyPassword } from '@/lib/auth';
import type { Role } from '@/lib/store';

export const runtime = 'nodejs';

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
    const body = (await req.json()) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase() || '';
    const password = body.password || '';

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    if (!isTidbConfigured()) {
      return NextResponse.json({
        mode: 'demo',
        user: { id: 'demo-admin', email, full_name: 'Demo Admin', role: 'admin' as Role },
      });
    }

    const pool = getTidbPool();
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
