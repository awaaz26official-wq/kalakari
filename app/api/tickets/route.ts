import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { ensureAppSchema, getTidbPool, isTidbConfigured } from '@/lib/tidb';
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
  cnic: string;
  persons: number;
  status: TicketStatus;
  used_at: string | null;
  created_at: string;
}

const TICKET_COLUMNS =
  'id, code, ticket_no, event_id, guest_name, contact, cnic, persons, status, used_at, created_at';

export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ configured: false, tickets: [] });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const pool = getTidbPool();
  await ensureAppSchema(pool);
  const [rows] = await pool.query<TicketRow[]>(
    `SELECT ${TICKET_COLUMNS} FROM tickets ORDER BY created_at DESC`
  );
  return NextResponse.json({ configured: true, tickets: rows });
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
  await ensureAppSchema(pool);

  // Sequential serial per event so admins can tell how many tickets were issued.
  const [maxRows] = await pool.execute<RowDataPacket[]>(
    'SELECT COALESCE(MAX(ticket_no), 0) AS maxNo FROM tickets WHERE event_id = ?',
    [event_id]
  );
  const ticket_no = Number((maxRows[0] as { maxNo?: number })?.maxNo || 0) + 1;

  await pool.execute(
    `INSERT INTO tickets (id, code, ticket_no, event_id, guest_name, contact, status)
     VALUES (?, ?, ?, ?, ?, ?, 'approved')`,
    [id, code, ticket_no, event_id, guest_name, contact]
  );

  const [rows] = await pool.execute<TicketRow[]>(
    `SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = ? LIMIT 1`,
    [id]
  );

  return NextResponse.json({ ticket: rows[0] }, { status: 201 });
}

const VALID_STATUSES: TicketStatus[] = ['pending', 'approved', 'used', 'rejected'];

// Update a ticket's status on the collection route (id passed in the body).
// The /api/tickets/[id] dynamic sub-route was returning 404 in production, so
// this reuses the collection path that is known to be routed correctly.
export async function PATCH(req: Request) {
  try {
    if (!isTidbConfigured()) {
      return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
    }

    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await req.json()) as { id?: string; status?: TicketStatus };
    const id = body.id?.trim();
    const status = body.status;
    if (!id || !status || !VALID_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: 'A valid ticket id and status are required.' },
        { status: 400 }
      );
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

    const pool = getTidbPool();

    if (status === 'used') {
      const [result] = await pool.execute<ResultSetHeader>(
        `UPDATE tickets SET status = 'used', used_at = NOW() WHERE id = ? AND status = 'approved'`,
        [id]
      );
      if (result.affectedRows === 0) {
        const [current] = await pool.execute<TicketRow[]>(
          'SELECT status FROM tickets WHERE id = ? LIMIT 1',
          [id]
        );
        const currentStatus = current[0]?.status;
        if (!currentStatus) {
          return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
        }
        if (currentStatus === 'used') {
          return NextResponse.json({ error: 'This ticket was already scanned.' }, { status: 409 });
        }
        if (currentStatus === 'pending') {
          return NextResponse.json(
            { error: 'This ticket is not approved yet. Ask the admin to approve it.' },
            { status: 409 }
          );
        }
        if (currentStatus === 'rejected') {
          return NextResponse.json({ error: 'This ticket was rejected.' }, { status: 409 });
        }
        return NextResponse.json({ error: 'Ticket could not be scanned.' }, { status: 409 });
      }
    } else {
      await pool.execute('UPDATE tickets SET status = ? WHERE id = ?', [status, id]);
    }

    await ensureAppSchema(pool);
    const [rows] = await pool.query<TicketRow[]>(
      `SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = ? LIMIT 1`,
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

// Delete a ticket (admin only). The id is passed in the body for the same
// reason PATCH uses the collection route instead of /api/tickets/[id].
export async function DELETE(req: Request) {
  try {
    if (!isTidbConfigured()) {
      return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
    }

    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return NextResponse.json({ error: 'Only admins can delete tickets.' }, { status: 403 });
    }

    const body = (await req.json()) as { id?: string };
    const id = body.id?.trim();
    if (!id) {
      return NextResponse.json({ error: 'A ticket id is required.' }, { status: 400 });
    }

    const pool = getTidbPool();
    const [result] = await pool.execute<ResultSetHeader>('DELETE FROM tickets WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to delete ticket.' },
      { status: 500 }
    );
  }
}
