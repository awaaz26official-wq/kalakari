export type Role = 'admin' | 'scanner';
export type TicketStatus = 'pending' | 'approved' | 'used' | 'rejected';
export type PublishStatus = 'draft' | 'published';
export type BookingStatus =
  | 'payment_pending'
  | 'under_verification'
  | 'payment_approved'
  | 'ticket_issued'
  | 'rejected';

export interface PriceTier {
  name: string;
  price: number;
}

export interface EventRecord {
  id: string;
  name: string;
  event_date: string;
  event_time: string;
  venue: string;
  description: string;
  poster: string;
  price_tiers: PriceTier[];
  booking_deadline: string | null;
  publish_status: PublishStatus;
  payment_details: string;
  ticket_design: string;
  created_at: string;
}

export interface TicketRecord {
  id: string;
  code: string;
  // Per-event running serial number (1, 2, 3 …) so admins can see how many
  // tickets have been issued.
  ticket_no: number;
  event_id: string;
  guest_name: string;
  contact: string;
  cnic: string;
  persons: number;
  status: TicketStatus;
  created_at: string;
  used_at?: string | null;
}

export interface AssignmentRecord {
  id: string;
  event_id: string;
  staff_email: string;
  role: Role;
  created_at: string;
}

export interface BookingRecord {
  id: string;
  event_id: string;
  guest_name: string;
  contact: string;
  cnic: string;
  persons: number;
  price_tier: string;
  amount: number;
  payment_reference: string;
  payment_proof: string;
  status: BookingStatus;
  ticket_id: string | null;
  review_note: string;
  created_at: string;
  updated_at: string;
}

interface DemoState {
  events: EventRecord[];
  tickets: TicketRecord[];
  assignments: AssignmentRecord[];
  demoUser?: { email: string; role: Role } | null;
}

const STORAGE_KEY = 'kalakari_demo_state_v1';

const EMPTY_STATE: DemoState = {
  events: [],
  tickets: [],
  assignments: [],
  demoUser: null,
};

// price_tiers is stored as a JSON string in the database and as an array in the
// app/demo state — this normalizes either representation.
export function parsePriceTiers(value: unknown): PriceTier[] {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      raw = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .map((tier) => {
      const t = tier as { name?: unknown; price?: unknown };
      return {
        name: String(t.name ?? '').trim(),
        price: Number(t.price) || 0,
      };
    })
    .filter((tier) => tier.name.length > 0);
}

function normalizeEvent(event: Partial<EventRecord>): EventRecord {
  return {
    id: String(event.id ?? ''),
    name: String(event.name ?? ''),
    event_date: String(event.event_date ?? ''),
    event_time: String(event.event_time ?? ''),
    venue: String(event.venue ?? ''),
    description: String(event.description ?? ''),
    poster: String(event.poster ?? ''),
    price_tiers: parsePriceTiers(event.price_tiers),
    booking_deadline: event.booking_deadline ? String(event.booking_deadline) : null,
    publish_status: event.publish_status === 'published' ? 'published' : 'draft',
    payment_details: String(event.payment_details ?? ''),
    ticket_design: String(event.ticket_design ?? ''),
    created_at: String(event.created_at ?? new Date().toISOString()),
  };
}

function readState(): DemoState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    return {
      events: Array.isArray(parsed.events) ? parsed.events.map(normalizeEvent) : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
      demoUser: parsed.demoUser ?? null,
    };
  } catch {
    return EMPTY_STATE;
  }
}

function writeState(state: DemoState) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid(prefix: string) {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export function getDemoState(): DemoState {
  return readState();
}

export function setDemoUser(email: string, role: Role = 'admin') {
  const state = readState();
  state.demoUser = { email, role };
  writeState(state);
}

export function clearDemoUser() {
  const state = readState();
  state.demoUser = null;
  writeState(state);
}

export function addDemoEvent(input: {
  name: string;
  event_date: string;
  event_time?: string;
  venue: string;
  description?: string;
  poster?: string;
  price_tiers?: PriceTier[];
  booking_deadline?: string | null;
  publish_status?: PublishStatus;
  payment_details?: string;
  ticket_design?: string;
}): EventRecord {
  const state = readState();
  const record = normalizeEvent({
    id: uid('evt'),
    name: input.name,
    event_date: input.event_date,
    event_time: input.event_time,
    venue: input.venue,
    description: input.description,
    poster: input.poster,
    price_tiers: input.price_tiers,
    booking_deadline: input.booking_deadline ?? null,
    publish_status: input.publish_status,
    payment_details: input.payment_details,
    ticket_design: input.ticket_design,
    created_at: new Date().toISOString(),
  });
  state.events = [record, ...state.events];
  writeState(state);
  return record;
}

export function updateDemoEvent(
  id: string,
  patch: Partial<Omit<EventRecord, 'id' | 'created_at'>>
): EventRecord | null {
  const state = readState();
  let updated: EventRecord | null = null;
  state.events = state.events.map((event) => {
    if (event.id !== id) return event;
    updated = normalizeEvent({ ...event, ...patch });
    return updated;
  });
  writeState(state);
  return updated;
}

export function addDemoAssignment(
  event_id: string,
  staff_email: string,
  role: Role
): AssignmentRecord {
  const state = readState();
  const record: AssignmentRecord = {
    id: uid('asg'),
    event_id,
    staff_email: staff_email.trim(),
    role,
    created_at: new Date().toISOString(),
  };
  state.assignments = [record, ...state.assignments];
  writeState(state);
  return record;
}

export function removeDemoAssignment(id: string) {
  const state = readState();
  state.assignments = state.assignments.filter((a) => a.id !== id);
  writeState(state);
}

export function removeDemoEvent(id: string) {
  const state = readState();
  state.events = state.events.filter((e) => e.id !== id);
  state.tickets = state.tickets.filter((t) => t.event_id !== id);
  state.assignments = state.assignments.filter((a) => a.event_id !== id);
  writeState(state);
}

export function addDemoTicket(
  event_id: string,
  guest_name: string,
  contact: string,
  cnic: string,
  persons: number,
  status: TicketStatus = 'pending'
): TicketRecord {
  const state = readState();
  const code = `KLK-${uid('T').toUpperCase().slice(2)}`;
  const ticket_no =
    state.tickets.reduce((max, t) => (t.event_id === event_id ? Math.max(max, t.ticket_no || 0) : max), 0) + 1;
  const record: TicketRecord = {
    id: uid('tkt'),
    code,
    ticket_no,
    event_id,
    guest_name: guest_name.trim(),
    contact: contact.trim(),
    cnic: cnic.trim(),
    persons,
    status,
    created_at: new Date().toISOString(),
    used_at: null,
  };
  state.tickets = [record, ...state.tickets];
  writeState(state);
  return record;
}

export function updateDemoTicketStatus(id: string, status: TicketStatus): TicketRecord | null {
  const state = readState();
  let updated: TicketRecord | null = null;
  state.tickets = state.tickets.map((t) => {
    if (t.id !== id) return t;
    updated = {
      ...t,
      status,
      used_at: status === 'used' ? new Date().toISOString() : t.used_at,
    };
    return updated;
  });
  writeState(state);
  return updated;
}

export function removeDemoTicket(id: string) {
  const state = readState();
  state.tickets = state.tickets.filter((t) => t.id !== id);
  writeState(state);
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  payment_pending: 'Payment Pending',
  under_verification: 'Under Verification',
  payment_approved: 'Payment Approved',
  ticket_issued: 'Ticket Issued',
  rejected: 'Rejected',
};

export const BOOKING_STATUS_FLOW: BookingStatus[] = [
  'payment_pending',
  'under_verification',
  'payment_approved',
  'ticket_issued',
  'rejected',
];
