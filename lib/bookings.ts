import type { RowDataPacket } from 'mysql2';
import type { BookingRecord, BookingStatus } from '@/lib/store';

export interface BookingRow extends RowDataPacket {
  id: string;
  event_id: string;
  guest_name: string;
  contact: string;
  cnic: string;
  persons: number;
  price_tier: string;
  amount: string | number;
  payment_reference: string;
  payment_proof: string | null;
  status: BookingStatus;
  ticket_id: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

export const BOOKING_COLUMNS =
  'id, event_id, guest_name, contact, cnic, persons, price_tier, amount, payment_reference, payment_proof, status, ticket_id, review_note, created_at, updated_at';

export function mapBookingRow(row: BookingRow): BookingRecord {
  return {
    id: row.id,
    event_id: row.event_id,
    guest_name: row.guest_name,
    contact: row.contact || '',
    cnic: row.cnic || '',
    persons: Number(row.persons) || 1,
    price_tier: row.price_tier || '',
    amount: Number(row.amount) || 0,
    payment_reference: row.payment_reference || '',
    payment_proof: row.payment_proof || '',
    status: row.status,
    ticket_id: row.ticket_id || null,
    review_note: row.review_note || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
