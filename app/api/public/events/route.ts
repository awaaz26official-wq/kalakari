import { NextResponse } from 'next/server';
import { ensureAppSchema, getTidbPool, isTidbConfigured } from '@/lib/tidb';
import { EVENT_COLUMNS, mapEventRow, type EventRow } from '@/lib/events';

export const runtime = 'nodejs';

// Public, unauthenticated listing of published upcoming events. Drafts and past
// events are never exposed here.
export async function GET() {
  if (!isTidbConfigured()) {
    return NextResponse.json({ configured: false, events: [] });
  }

  const pool = getTidbPool();
  await ensureAppSchema(pool);
  const [rows] = await pool.query<EventRow[]>(
    `SELECT ${EVENT_COLUMNS} FROM events
     WHERE publish_status = 'published'
       AND (event_date >= CURDATE() OR (booking_deadline IS NOT NULL AND booking_deadline >= CURDATE()))
     ORDER BY event_date ASC`
  );

  return NextResponse.json({ configured: true, events: rows.map(mapEventRow) });
}
