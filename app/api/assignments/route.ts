import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { getSessionUser } from '@/lib/auth';
import type { Role } from '@/lib/store';

export const runtime = 'nodejs';

interface AssignmentRow extends RowDataPacket {
  id: string;
  event_id: string;
  staff_email: string;
  role: Role;
  created_at: string;
}

export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ configured: false, assignments: [] });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const pool = getTidbPool();
  const [rows] = await pool.query<AssignmentRow[]>(
    'SELECT id, event_id, staff_email, role, created_at FROM event_staff ORDER BY created_at DESC'
  );
  return NextResponse.json({ configured: true, assignments: rows });
}

export async function POST(req: Request) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json()) as {
    event_id?: string;
    staff_email?: string;
    role?: Role;
  };
  const event_id = body.event_id?.trim() || '';
  const staff_email = body.staff_email?.trim().toLowerCase() || '';
  const role: Role = body.role && ['admin', 'focal', 'scanner'].includes(body.role) ? body.role : 'scanner';

  if (!event_id || !staff_email) {
    return NextResponse.json({ error: 'Event and staff email are required.' }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const pool = getTidbPool();
  await pool.execute(
    'INSERT INTO event_staff (id, event_id, staff_email, role) VALUES (?, ?, ?, ?)',
    [id, event_id, staff_email, role]
  );

  const [rows] = await pool.execute<AssignmentRow[]>(
    'SELECT id, event_id, staff_email, role, created_at FROM event_staff WHERE id = ? LIMIT 1',
    [id]
  );

  return NextResponse.json({ assignment: rows[0] }, { status: 201 });
}
