import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { getSessionUser } from '@/lib/auth';

export const runtime = 'nodejs';

interface EventRow extends RowDataPacket {
  id: string;
  name: string;
  event_date: string;
  venue: string;
  created_at: string;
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
  const [rows] = await pool.query<EventRow[]>(
    'SELECT id, name, event_date, venue, created_at FROM events ORDER BY created_at DESC'
  );
  return NextResponse.json({ configured: true, events: rows });
}

export async function POST(req: Request) {
  if (!isTidbConfigured()) {
    return NextResponse.json({ error: 'TiDB is not configured.' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json()) as { name?: string; event_date?: string; venue?: string };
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
  const pool = getTidbPool();
  await pool.execute(
    'INSERT INTO events (id, name, event_date, venue) VALUES (?, ?, ?, ?)',
    [id, name, event_date, venue]
  );

  const [rows] = await pool.execute<EventRow[]>(
    'SELECT id, name, event_date, venue, created_at FROM events WHERE id = ? LIMIT 1',
    [id]
  );

  return NextResponse.json({ event: rows[0] }, { status: 201 });
}
