import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { ResultSetHeader } from 'mysql2';
import { ensureAppSchema, getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { getSessionUser } from '@/lib/auth';
import { parsePriceTiers, type PriceTier, type PublishStatus } from '@/lib/store';
import { EVENT_COLUMNS, mapEventRow, type EventRow } from '@/lib/events';

export const runtime = 'nodejs';

interface EventPayload {
  name?: string;
  event_date?: string;
  event_time?: string;
  venue?: string;
  description?: string;
  poster?: string;
  price_tiers?: PriceTier[] | string;
  booking_deadline?: string | null;
  publish_status?: PublishStatus;
  payment_details?: string;
  ticket_design?: string;
}

function serializeTiers(value: EventPayload['price_tiers']): string {
  return JSON.stringify(parsePriceTiers(value));
}

export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ configured: false, events: [] });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const pool = getTidbPool();
  await ensureAppSchema(pool);
  const [rows] = await pool.query<EventRow[]>(
    `SELECT ${EVENT_COLUMNS} FROM events ORDER BY created_at DESC`
  );
  return NextResponse.json({ configured: true, events: rows.map(mapEventRow) });
}

export async function POST(req: Request) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json()) as EventPayload;
  const name = body.name?.trim() || '';
  const event_date = body.event_date?.trim() || '';
  const venue = body.venue?.trim() || '';

  if (!name || !event_date || !venue) {
    return NextResponse.json(
      { error: 'Event name, date, and venue are required.' },
      { status: 400 }
    );
  }

  const id = crypto.randomUUID();
  const publish_status: PublishStatus = body.publish_status === 'published' ? 'published' : 'draft';
  const pool = getTidbPool();
  await ensureAppSchema(pool);
  await pool.execute(
    `INSERT INTO events
       (id, name, event_date, event_time, venue, description, poster, price_tiers,
        booking_deadline, publish_status, payment_details, ticket_design)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      name,
      event_date,
      body.event_time?.trim() || '',
      venue,
      body.description?.trim() || '',
      body.poster || '',
      serializeTiers(body.price_tiers),
      body.booking_deadline?.trim() || null,
      publish_status,
      body.payment_details?.trim() || '',
      body.ticket_design || '',
    ]
  );

  const [rows] = await pool.execute<EventRow[]>(
    `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? LIMIT 1`,
    [id]
  );

  return NextResponse.json({ event: mapEventRow(rows[0]) }, { status: 201 });
}

export async function PATCH(req: Request) {
  try {
    if (!isTidbConfigured()) {
      return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
    }

    const user = await getSessionUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = (await req.json()) as EventPayload & { id?: string };
    const id = body.id?.trim();
    if (!id) {
      return NextResponse.json({ error: 'An event id is required.' }, { status: 400 });
    }

    const pool = getTidbPool();
    await ensureAppSchema(pool);
    const [existingRows] = await pool.execute<EventRow[]>(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? LIMIT 1`,
      [id]
    );
    const current = existingRows[0];
    if (!current) {
      return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
    }

    // Only overwrite fields the client actually sent, otherwise keep stored values.
    const name = body.name !== undefined ? body.name.trim() : current.name;
    const event_date = body.event_date !== undefined ? body.event_date.trim() : current.event_date;
    const event_time =
      body.event_time !== undefined ? body.event_time.trim() : current.event_time || '';
    const venue = body.venue !== undefined ? body.venue.trim() : current.venue;
    const description =
      body.description !== undefined ? body.description.trim() : current.description || '';
    const poster = body.poster !== undefined ? body.poster : current.poster || '';
    const price_tiers =
      body.price_tiers !== undefined ? serializeTiers(body.price_tiers) : current.price_tiers || '[]';
    const booking_deadline =
      body.booking_deadline !== undefined
        ? body.booking_deadline?.trim() || null
        : current.booking_deadline;
    const publish_status: PublishStatus =
      body.publish_status !== undefined
        ? body.publish_status === 'published'
          ? 'published'
          : 'draft'
        : current.publish_status === 'published'
          ? 'published'
          : 'draft';
    const payment_details =
      body.payment_details !== undefined ? body.payment_details.trim() : current.payment_details || '';
    const ticket_design =
      body.ticket_design !== undefined ? body.ticket_design : current.ticket_design || '';

    if (!name || !event_date || !venue) {
      return NextResponse.json(
        { error: 'Event name, date, and venue are required.' },
        { status: 400 }
      );
    }

    await pool.execute(
      `UPDATE events SET
         name = ?, event_date = ?, event_time = ?, venue = ?, description = ?, poster = ?,
         price_tiers = ?, booking_deadline = ?, publish_status = ?, payment_details = ?, ticket_design = ?
       WHERE id = ?`,
      [
        name,
        event_date,
        event_time,
        venue,
        description,
        poster,
        price_tiers,
        booking_deadline,
        publish_status,
        payment_details,
        ticket_design,
        id,
      ]
    );

    const [rows] = await pool.execute<EventRow[]>(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? LIMIT 1`,
      [id]
    );

    return NextResponse.json({ event: mapEventRow(rows[0]) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to update event.' },
      { status: 500 }
    );
  }
}

// Admin: delete an event. Tickets, staff assignments and bookings tied to the
// event are removed automatically (ON DELETE CASCADE foreign keys).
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
      return NextResponse.json({ error: 'An event id is required.' }, { status: 400 });
    }

    const pool = getTidbPool();
    await ensureAppSchema(pool);
    const [result] = await pool.execute<ResultSetHeader>('DELETE FROM events WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to delete event.' },
      { status: 500 }
    );
  }
}
