import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { getSessionUser } from '@/lib/auth';
import type { Role } from '@/lib/store';

export const runtime = 'nodejs';

interface UserListRow extends RowDataPacket {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  active: number;
  created_at: string;
}

export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ configured: false, users: [] });
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const pool = getTidbPool();
  const [rows] = await pool.query<UserListRow[]>(
    'SELECT id, email, full_name, role, active, created_at FROM users ORDER BY created_at DESC'
  );
  return NextResponse.json({
    configured: true,
    users: rows.map((r) => ({ ...r, active: Boolean(r.active) })),
  });
}
