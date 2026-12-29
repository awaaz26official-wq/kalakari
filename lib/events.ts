import type { RowDataPacket } from 'mysql2';
import { parsePriceTiers, type EventRecord } from '@/lib/store';

export interface EventRow extends RowDataPacket {
  id: string;
  name: string;
  event_date: string;
  event_time: string | null;
  venue: string;
  description: string | null;
  poster: string | null;
  price_tiers: string | null;
  booking_deadline: string | null;
  publish_status: string | null;
  payment_details: string | null;
  ticket_design: string | null;
  created_at: string;
}

// Column list reused by every events query so the mapper stays in sync.
export const EVENT_COLUMNS =
  'id, name, event_date, event_time, venue, description, poster, price_tiers, booking_deadline, publish_status, payment_details, ticket_design, created_at';

export function mapEventRow(row: EventRow): EventRecord {
  return {
    id: row.id,
    name: row.name,
    event_date: row.event_date,
    event_time: row.event_time || '',
    venue: row.venue,
    description: row.description || '',
    poster: row.poster || '',
    price_tiers: parsePriceTiers(row.price_tiers),
    booking_deadline: row.booking_deadline || null,
    publish_status: row.publish_status === 'published' ? 'published' : 'draft',
    payment_details: row.payment_details || '',
    ticket_design: row.ticket_design || '',
    created_at: row.created_at,
  };
}
