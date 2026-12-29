import { NextResponse } from 'next/server';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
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

const VALID_STATUSES: TicketStatus[] = ['pending', 'approved', 'used', 'rejected'];

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!isTidbConfigured()) {
      return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
    }

    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await req.json()) as { status?: TicketStatus };
    const status = body.status;
    if (!status || !VALID_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid ticket status.' }, { status: 400 });
    }

    if (status === 'used' && !isRoleAllowed(user.role, ['scanner'])) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (status !== 'used' && user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only admins can approve or reject tickets.' },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const pool = getTidbPool();

    if (status === 'used') {
      // Atomic conditional update prevents double-scanning across two phones at once
      const [result] = await pool.execute<ResultSetHeader>(
        `UPDATE tickets SET status = 'used', used_at = NOW() WHERE id = ? AND status = 'approved'`,
        [id]
      );
      if (result.affectedRows === 0) {
        return NextResponse.json(
          { error: 'Ticket is not approved or was already scanned.' },
          { status: 409 }
        );
      }
    } else {
      await pool.execute('UPDATE tickets SET status = ? WHERE id = ?', [status, id]);
    }

    const [rows] = await pool.execute<TicketRow[]>(
      'SELECT id, code, ticket_no, event_id, guest_name, contact, status, used_at, created_at FROM tickets WHERE id = ? LIMIT 1',
      [id]
    );

    if (!rows[0]) {
      return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
    }

    return NextResponse.json({ ticket: rows[0] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to update ticket.' },
      { status: 500 }
    );
  }
}
