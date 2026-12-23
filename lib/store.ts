export type Role = 'admin' | 'focal' | 'scanner';
export type TicketStatus = 'pending' | 'approved' | 'used' | 'rejected';

export interface EventRecord {
  id: string;
  name: string;
  event_date: string;
  venue: string;
  created_at: string;
}

export interface TicketRecord {
  id: string;
  code: string;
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

function readState(): DemoState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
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

export function addDemoEvent(name: string, event_date: string, venue: string): EventRecord {
  const state = readState();
  const record: EventRecord = {
    id: uid('evt'),
    name: name.trim(),
    event_date,
    venue: venue.trim(),
    created_at: new Date().toISOString(),
  };
  state.events = [record, ...state.events];
  writeState(state);
  return record;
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
  const record: TicketRecord = {
    id: uid('tkt'),
    code,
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
