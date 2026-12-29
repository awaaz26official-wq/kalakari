import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { ensureAppSchema, getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { getSessionUser } from '@/lib/auth';
import { BOOKING_STATUS_FLOW, type BookingStatus } from '@/lib/store';
import { BOOKING_COLUMNS, mapBookingRow, type BookingRow } from '@/lib/bookings';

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
  status: string;
  used_at: string | null;
  created_at: string;
}

const TICKET_COLUMNS =
  'id, code, ticket_no, event_id, guest_name, contact, cnic, persons, status, used_at, created_at';

// Admin: list every booking (payment queue) newest first.
export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ configured: false, bookings: [] });
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const pool = getTidbPool();
  await ensureAppSchema(pool);
  const [rows] = await pool.query<BookingRow[]>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings ORDER BY created_at DESC`
  );
  return NextResponse.json({ configured: true, bookings: rows.map(mapBookingRow) });
}

// Admin: move a booking through the verification flow. Approving a payment keeps
// it as "payment_approved"; issuing a ticket creates the real ticket row and
// links it back to the booking.
export async function PATCH(req: Request) {
  try {
    if (!isTidbConfigured()) {
      return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
    }

    const user = await getSessionUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = (await req.json()) as { id?: string; status?: BookingStatus; review_note?: string };
    const id = body.id?.trim();
    const status = body.status;
    if (!id || !status || !BOOKING_STATUS_FLOW.includes(status)) {
      return NextResponse.json(
        { error: 'A valid booking id and status are required.' },
        { status: 400 }
      );
    }

    const pool = getTidbPool();
    await ensureAppSchema(pool);

    const [bookingRows] = await pool.execute<BookingRow[]>(
      `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ? LIMIT 1`,
      [id]
    );
    const current = bookingRows[0];
    if (!current) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    }

    const review_note = body.review_note !== undefined ? body.review_note.trim() : current.review_note || '';

    if (status === 'ticket_issued') {
      if (current.ticket_id) {
        return NextResponse.json({ error: 'A ticket has already been issued for this booking.' }, { status: 409 });
      }

      const ticketId = crypto.randomUUID();
      const code = `KLK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const [maxRows] = await pool.execute<RowDataPacket[]>(
        'SELECT COALESCE(MAX(ticket_no), 0) AS maxNo FROM tickets WHERE event_id = ?',
        [current.event_id]
      );
      const ticket_no = Number((maxRows[0] as { maxNo?: number })?.maxNo || 0) + 1;
      await pool.execute(
        `INSERT INTO tickets (id, code, ticket_no, event_id, guest_name, contact, cnic, persons, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved')`,
        [
          ticketId,
          code,
          ticket_no,
          current.event_id,
          current.guest_name,
          current.contact || '',
          current.cnic || '',
          Number(current.persons) || 1,
        ]
      );
      await pool.execute('UPDATE bookings SET status = ?, ticket_id = ?, review_note = ? WHERE id = ?', [
        'ticket_issued',
        ticketId,
        review_note,
        id,
      ]);

      const [ticketRows] = await pool.execute<TicketRow[]>(
        `SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = ? LIMIT 1`,
        [ticketId]
      );
      const [updatedRows] = await pool.execute<BookingRow[]>(
        `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ? LIMIT 1`,
        [id]
      );

      return NextResponse.json({
        booking: mapBookingRow(updatedRows[0]),
        ticket: ticketRows[0],
      });
    }

    await pool.execute('UPDATE bookings SET status = ?, review_note = ? WHERE id = ?', [
      status,
      review_note,
      id,
    ]);

    const [updatedRows] = await pool.execute<BookingRow[]>(
      `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ? LIMIT 1`,
      [id]
    );
    return NextResponse.json({ booking: mapBookingRow(updatedRows[0]) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to update booking.' },
      { status: 500 }
    );
  }
}

// Admin: remove a booking (and any ticket it generated).
export async function DELETE(req: Request) {
  try {
    if (!isTidbConfigured()) {
      return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
    }

    const user = await getSessionUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = (await req.json()) as { id?: string };
    const id = body.id?.trim();
    if (!id) {
      return NextResponse.json({ error: 'A booking id is required.' }, { status: 400 });
    }

    const pool = getTidbPool();
    const [rows] = await pool.execute<BookingRow[]>(
      `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ? LIMIT 1`,
      [id]
    );
    const booking = rows[0];
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    }

    if (booking.ticket_id) {
      await pool.execute<ResultSetHeader>('DELETE FROM tickets WHERE id = ?', [booking.ticket_id]);
    }
    await pool.execute<ResultSetHeader>('DELETE FROM bookings WHERE id = ?', [id]);

    return NextResponse.json({ deleted: id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to delete booking.' },
      { status: 500 }
    );
  }
}
