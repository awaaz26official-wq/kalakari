import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { getSessionUser, isRoleAllowed } from '@/lib/auth';
import type { TicketStatus } from '@/lib/store';

export const runtime = 'nodejs';

interface TicketRow extends RowDataPacket {
  id: string;
  code: string;
  ticket_no: number;
  event_id: string;
  guest_name: string;
  contact: string;
  status: TicketStatus;
  used_at: string | null;
  created_at: string;
}

export async function GET(req: Request) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user || !isRoleAllowed(user.role, ['scanner'])) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code')?.trim().toUpperCase() || '';
  if (!code) {
    return NextResponse.json({ error: 'Ticket code is required.' }, { status: 400 });
  }

  const pool = getTidbPool();
  const [rows] = await pool.execute<TicketRow[]>(
    'SELECT id, code, ticket_no, event_id, guest_name, contact, status, used_at, created_at FROM tickets WHERE UPPER(code) = ? LIMIT 1',
    [code]
  );

  if (!rows[0]) {
    return NextResponse.json({ ticket: null }, { status: 404 });
  }

  return NextResponse.json({ ticket: rows[0] });
}
