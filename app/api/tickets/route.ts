import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { getSessionUser, isRoleAllowed } from '@/lib/auth';
import type { TicketStatus } from '@/lib/store';

export const runtime = 'nodejs';

interface TicketRow extends RowDataPacket {
  id: string;
  code: string;
  event_id: string;
  guest_name: string;
  contact: string;
  status: TicketStatus;
  used_at: string | null;
  created_at: string;
}

export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ configured: false, tickets: [] });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const pool = getTidbPool();
  const [rows] = await pool.query<TicketRow[]>(
    'SELECT id, code, event_id, guest_name, contact, status, used_at, created_at FROM tickets ORDER BY created_at DESC'
  );
  return NextResponse.json({ configured: true, tickets: rows });
}

export async function POST(req: Request) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user || !isRoleAllowed(user.role, ['focal'])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json()) as {
    event_id?: string;
    guest_name?: string;
    contact?: string;
  };
  const event_id = body.event_id?.trim() || '';
  const guest_name = body.guest_name?.trim() || '';
  const contact = body.contact?.trim() || '';

  if (!event_id || !guest_name) {
    return NextResponse.json({ error: 'Event and guest name are required.' }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const code = `KLK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const pool = getTidbPool();
  await pool.execute(
    `INSERT INTO tickets (id, code, event_id, guest_name, contact, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
    [id, code, event_id, guest_name, contact]
  );

  const [rows] = await pool.execute<TicketRow[]>(
    'SELECT id, code, event_id, guest_name, contact, status, used_at, created_at FROM tickets WHERE id = ? LIMIT 1',
    [id]
  );

  return NextResponse.json({ ticket: rows[0] }, { status: 201 });
}
