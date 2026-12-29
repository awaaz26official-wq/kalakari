import { NextResponse } from 'next/server';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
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

const VALID_ROLES: Role[] = ['admin', 'scanner'];

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
  }

  const session = await getSessionUser();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await context.params;
  const body = (await req.json()) as { role?: Role; active?: boolean };

  if (body.role !== undefined && !VALID_ROLES.includes(body.role)) {
    return NextResponse.json({ error: 'Invalid role.' }, { status: 400 });
  }

  const pool = getTidbPool();
  if (id === session.id && (body.active === false || (body.role && body.role !== 'admin'))) {
    return NextResponse.json(
      { error: 'You cannot deactivate or demote your own admin account.' },
      { status: 400 }
    );
  }

  const updates: string[] = [];
  const params: (string | number)[] = [];

  if (body.role !== undefined) {
    updates.push('role = ?');
    params.push(body.role);
  }
  if (body.active !== undefined) {
    updates.push('active = ?');
    params.push(body.active ? 1 : 0);
  }

  if (updates.length === 0) {
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
  }

  params.push(id);
  await pool.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

  const [rows] = await pool.execute<UserListRow[]>(
    'SELECT id, email, full_name, role, active, created_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );

  if (!rows[0]) {
    return NextResponse.json({ error: 'User not found.' }, { status: 404 });
  }

  return NextResponse.json({ user: { ...rows[0], active: Boolean(rows[0].active) } });
}

// Admin: permanently delete a login. Guards against deleting your own account
// and against removing the last remaining admin.
export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
  }

  const session = await getSessionUser();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await context.params;
  if (id === session.id) {
    return NextResponse.json({ error: 'You cannot delete your own account.' }, { status: 400 });
  }

  const pool = getTidbPool();
  const [target] = await pool.execute<UserListRow[]>(
    'SELECT id, email, full_name, role, active, created_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );
  const user = target[0];
  if (!user) {
    return NextResponse.json({ error: 'User not found.' }, { status: 404 });
  }

  if (user.role === 'admin') {
    const [adminRows] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'admin'"
    );
    if (Number((adminRows[0] as { count?: number })?.count || 0) <= 1) {
      return NextResponse.json(
        { error: 'You cannot delete the last remaining admin.' },
        { status: 400 }
      );
    }
  }

  await pool.execute<ResultSetHeader>('DELETE FROM users WHERE id = ?', [id]);
  return NextResponse.json({ deleted: id });
}
