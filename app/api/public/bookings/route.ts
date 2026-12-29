import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { ensureAppSchema, getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { parsePriceTiers } from '@/lib/store';
import { EVENT_COLUMNS, mapEventRow, type EventRow } from '@/lib/events';
import { BOOKING_COLUMNS, mapBookingRow, type BookingRow } from '@/lib/bookings';

export const runtime = 'nodejs';

const MAX_PROOF_CHARS = 8_000_000; // ~6MB decoded — guard against oversized uploads

// Public: a guest submits a booking from the /events page and attaches a payment
// screenshot. No auth — the booking lands in the admin "Payments" queue.
export async function POST(req: Request) {
  try {
    if (!isTidbConfigured()) {
      return NextResponse.json({ error: 'Booking is not available yet.' }, { status: 503 });
    }

    const body = (await req.json()) as {
      event_id?: string;
      guest_name?: string;
      contact?: string;
      cnic?: string;
      persons?: number | string;
      price_tier?: string;
      payment_reference?: string;
      payment_proof?: string;
    };

    const event_id = body.event_id?.trim() || '';
    const guest_name = body.guest_name?.trim() || '';
    const contact = body.contact?.trim() || '';
    const cnic = body.cnic?.trim() || '';
    const persons = Number(body.persons) > 0 ? Math.floor(Number(body.persons)) : 1;
    const price_tier = body.price_tier?.trim() || '';
    const payment_reference = body.payment_reference?.trim() || '';
    const payment_proof = body.payment_proof || '';

    if (!event_id || !guest_name) {
      return NextResponse.json({ error: 'Event and guest name are required.' }, { status: 400 });
    }
    if (!contact) {
      return NextResponse.json({ error: 'A contact (phone or email) is required.' }, { status: 400 });
    }
    if (payment_proof.length > MAX_PROOF_CHARS) {
      return NextResponse.json(
        { error: 'Payment screenshot is too large (max ~6MB).' },
        { status: 413 }
      );
    }

    const pool = getTidbPool();
    await ensureAppSchema(pool);

    const [eventRows] = await pool.execute<EventRow[]>(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? LIMIT 1`,
      [event_id]
    );
    const eventRow = eventRows[0];
    if (!eventRow) {
      return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
    }
    const event = mapEventRow(eventRow);
    if (event.publish_status !== 'published') {
      return NextResponse.json({ error: 'This event is not open for booking.' }, { status: 400 });
    }

    const today = new Date().toISOString().slice(0, 10);
    if (event.booking_deadline && today > event.booking_deadline) {
      return NextResponse.json({ error: 'Booking for this event has closed.' }, { status: 400 });
    }

    const tier = event.price_tiers.find((t) => t.name === price_tier);
    if (!tier) {
      return NextResponse.json({ error: 'Please choose a valid ticket type.' }, { status: 400 });
    }
    const amount = tier.price * persons;

    const id = crypto.randomUUID();
    // A booking with no screenshot is "payment pending"; with one it becomes
    // "under verification" for the admin to review.
    const status = payment_proof ? 'under_verification' : 'payment_pending';

    await pool.execute(
      `INSERT INTO bookings
         (id, event_id, guest_name, contact, cnic, persons, price_tier, amount,
          payment_reference, payment_proof, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        event_id,
        guest_name,
        contact,
        cnic,
        persons,
        tier.name,
        amount,
        payment_reference,
        payment_proof,
        status,
      ]
    );

    return NextResponse.json(
      { booking: { id, status, price_tier: tier.name, amount, event_id, guest_name } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to create booking.' },
      { status: 500 }
    );
  }
}

// Public: look up a booking's status (and issued ticket) by its reference id.
export async function GET(req: Request) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'Booking is not available yet.' }, { status: 503 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id')?.trim() || '';
  if (!id) {
    return NextResponse.json({ error: 'A booking reference is required.' }, { status: 400 });
  }

  const pool = getTidbPool();
  await ensureAppSchema(pool);
  const [rows] = await pool.execute<BookingRow[]>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ? LIMIT 1`,
    [id]
  );
  const row = rows[0];
  if (!row) {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
  }

  const booking = mapBookingRow(row);
  let ticket: { code: string; event_id: string; guest_name: string } | null = null;
  if (booking.ticket_id) {
    const [ticketRows] = await pool.execute<
      (BookingRow & { code: string })[]
    >('SELECT code, event_id, guest_name FROM tickets WHERE id = ? LIMIT 1', [booking.ticket_id]);
    if (ticketRows[0]) {
      ticket = {
        code: ticketRows[0].code,
        event_id: ticketRows[0].event_id,
        guest_name: ticketRows[0].guest_name,
      };
    }
  }

  return NextResponse.json({
    booking: {
      id: booking.id,
      status: booking.status,
      event_id: booking.event_id,
      guest_name: booking.guest_name,
      price_tier: booking.price_tier,
      amount: booking.amount,
      review_note: booking.review_note,
      created_at: booking.created_at,
    },
    ticket,
  });
}
