'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import TopBar from '@/components/TopBar';
import TicketCard from '@/components/TicketCard';
import {
  BOOKING_STATUS_FLOW,
  BOOKING_STATUS_LABELS,
  addDemoAssignment,
  addDemoEvent,
  formatDisplayDate,
  getDemoState,
  removeDemoAssignment,
  removeDemoEvent,
  removeDemoTicket,
  updateDemoEvent,
  updateDemoTicketStatus,
  type AssignmentRecord,
  type BookingRecord,
  type BookingStatus,
  type EventRecord,
  type PriceTier,
  type PublishStatus,
  type Role,
  type TicketRecord,
  type TicketStatus,
} from '@/lib/store';

interface ManagedUser {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  active: boolean;
  created_at: string;
}

interface EventFormState {
  name: string;
  eventDate: string;
  eventTime: string;
  venue: string;
  description: string;
  poster: string;
  priceTiers: PriceTier[];
  bookingDeadline: string;
  publishStatus: PublishStatus;
  paymentDetails: string;
  ticketDesign: string;
}

const EMPTY_EVENT_FORM: EventFormState = {
  name: '',
  eventDate: '',
  eventTime: '',
  venue: '',
  description: '',
  poster: '',
  priceTiers: [{ name: '', price: 0 }],
  bookingDeadline: '',
  publishStatus: 'draft',
  paymentDetails: '',
  ticketDesign: '',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Accept larger source images, then downscale/compress them in the browser so the
// JSON payload stays well under the host request-size limit (Vercel ~4.5MB).
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8MB source image
const MAX_IMAGE_DIMENSION = 1600; // px on the longest side

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read image.'));
    img.src = src;
  });
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const original = await readFileAsDataUrl(file);
  // Animated images and SVGs can't be safely rasterized — keep them as-is.
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') return original;

  const img = await loadImage(original);
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return original;
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // WebP keeps transparency and stays small; fall back to JPEG where unsupported.
  let compressed = canvas.toDataURL('image/webp', 0.85);
  if (!compressed.startsWith('data:image/webp')) {
    compressed = canvas.toDataURL('image/jpeg', 0.85);
  }
  return compressed.length < original.length ? compressed : original;
}

export default function AdminPage() {
  const [tidbActive, setTidbActive] = useState(false);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [userMsg, setUserMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [ticketMsg, setTicketMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [bookingMsg, setBookingMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const [eventForm, setEventForm] = useState<EventFormState>(EMPTY_EVENT_FORM);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [posterName, setPosterName] = useState('');
  const [designName, setDesignName] = useState('');

  const [assignEventId, setAssignEventId] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<Role>('scanner');

  const [bookingFilter, setBookingFilter] = useState<BookingStatus | 'all'>('all');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [openTicketBookingId, setOpenTicketBookingId] = useState<string | null>(null);

  const [eventMsg, setEventMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [assignMsg, setAssignMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<{ email: string; role: Role } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const meRes = await fetch('/api/auth/me');
      const me = (await meRes.json()) as {
        configured?: boolean;
        user?: { email: string; role: Role } | null;
      };
      setCurrentUser(me.user ?? null);

      if (me.configured) {
        setTidbActive(true);
        const [evtRes, tktRes, asgRes, usrRes, bkgRes] = await Promise.all([
          fetch('/api/events'),
          fetch('/api/tickets'),
          fetch('/api/assignments'),
          fetch('/api/users'),
          fetch('/api/bookings'),
        ]);
        const evtData = (await evtRes.json()) as { events?: EventRecord[] };
        const tktData = (await tktRes.json()) as { tickets?: TicketRecord[] };
        const asgData = (await asgRes.json()) as { assignments?: AssignmentRecord[] };
        const usrData = usrRes.ok ? ((await usrRes.json()) as { users?: ManagedUser[] }) : { users: [] };
        const bkgData = bkgRes.ok ? ((await bkgRes.json()) as { bookings?: BookingRecord[] }) : { bookings: [] };
        const loadedEvents = evtData.events || [];
        setEvents(loadedEvents);
        setTickets(tktData.tickets || []);
        setAssignments(asgData.assignments || []);
        setUsers(usrData.users || []);
        setBookings(bkgData.bookings || []);
        if (!assignEventId && loadedEvents.length > 0) {
          setAssignEventId(loadedEvents[0].id);
        }
        return;
      }

      setTidbActive(false);
      const demo = getDemoState();
      setEvents(demo.events);
      setTickets(demo.tickets);
      setAssignments(demo.assignments);
      setBookings([]);
      if (!assignEventId && demo.events.length > 0) {
        setAssignEventId(demo.events[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = tickets.reduce(
    (acc, t) => {
      acc.total += 1;
      acc[t.status] += 1;
      return acc;
    },
    { total: 0, pending: 0, approved: 0, used: 0, rejected: 0 }
  );

  const eventMap = new Map(events.map((e) => [e.id, e]));
  const ticketMap = new Map(tickets.map((t) => [t.id, t]));

  // ---- Event form helpers -------------------------------------------------
  const updateForm = (patch: Partial<EventFormState>) =>
    setEventForm((prev) => ({ ...prev, ...patch }));

  const resetEventForm = () => {
    setEventForm(EMPTY_EVENT_FORM);
    setEditingEventId(null);
    setPosterName('');
    setDesignName('');
  };

  const handleStartEditEvent = (event: EventRecord) => {
    setEditingEventId(event.id);
    setEventForm({
      name: event.name,
      eventDate: event.event_date,
      eventTime: event.event_time,
      venue: event.venue,
      description: event.description,
      poster: event.poster,
      priceTiers: event.price_tiers.length > 0 ? event.price_tiers : [{ name: '', price: 0 }],
      bookingDeadline: event.booking_deadline || '',
      publishStatus: event.publish_status,
      paymentDetails: event.payment_details,
      ticketDesign: event.ticket_design,
    });
    setPosterName(event.poster ? 'Current poster' : '');
    setDesignName(event.ticket_design ? 'Current design' : '');
    setEventMsg(null);
    window.setTimeout(() => {
      document.getElementById('event-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleImageUpload = async (
    file: File | undefined,
    field: 'poster' | 'ticketDesign'
  ) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setEventMsg({ text: 'Images must be smaller than 8MB.', isError: true });
      return;
    }
    let dataUrl: string;
    try {
      dataUrl = await compressImageToDataUrl(file);
    } catch {
      setEventMsg({ text: 'Could not read that image. Try a different file.', isError: true });
      return;
    }
    if (field === 'poster') {
      updateForm({ poster: dataUrl });
      setPosterName(file.name);
    } else {
      updateForm({ ticketDesign: dataUrl });
      setDesignName(file.name);
    }
    setEventMsg(null);
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    setEventMsg(null);
    if (!eventForm.name.trim() || !eventForm.eventDate || !eventForm.venue.trim()) {
      setEventMsg({ text: 'Please fill in event name, date, and venue.', isError: true });
      return;
    }
    const tiers = eventForm.priceTiers.filter((t) => t.name.trim());

    const payload = {
      name: eventForm.name.trim(),
      event_date: eventForm.eventDate,
      event_time: eventForm.eventTime.trim(),
      venue: eventForm.venue.trim(),
      description: eventForm.description.trim(),
      poster: eventForm.poster,
      price_tiers: tiers,
      booking_deadline: eventForm.bookingDeadline || null,
      publish_status: eventForm.publishStatus,
      payment_details: eventForm.paymentDetails.trim(),
      ticket_design: eventForm.ticketDesign,
    };

    if (tidbActive) {
      const res = await fetch('/api/events', {
        method: editingEventId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingEventId ? { id: editingEventId, ...payload } : payload),
      });
      const data = (await res.json()) as { event?: EventRecord; error?: string };
      if (!res.ok || !data.event) {
        setEventMsg({ text: data.error || 'Failed to save event.', isError: true });
        return;
      }
      setEvents((prev) =>
        editingEventId
          ? prev.map((evt) => (evt.id === data.event!.id ? data.event! : evt))
          : [data.event!, ...prev]
      );
      if (!assignEventId) setAssignEventId(data.event.id);
    } else if (editingEventId) {
      const updated = updateDemoEvent(editingEventId, payload);
      if (updated) {
        setEvents((prev) => prev.map((evt) => (evt.id === updated.id ? updated : evt)));
      }
    } else {
      const created = addDemoEvent(payload);
      setEvents((prev) => [created, ...prev]);
      if (!assignEventId) setAssignEventId(created.id);
    }

    setEventMsg({ text: editingEventId ? 'Event updated.' : 'Event created.' });
    resetEventForm();
  };

  const handleTogglePublish = async (event: EventRecord) => {
    const nextStatus: PublishStatus = event.publish_status === 'published' ? 'draft' : 'published';
    setEventMsg(null);
    if (tidbActive) {
      const res = await fetch('/api/events', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: event.id, publish_status: nextStatus }),
      });
      const data = (await res.json()) as { event?: EventRecord; error?: string };
      if (!res.ok || !data.event) {
        setEventMsg({ text: data.error || 'Failed to update publish status.', isError: true });
        return;
      }
      setEvents((prev) => prev.map((evt) => (evt.id === data.event!.id ? data.event! : evt)));
    } else {
      const updated = updateDemoEvent(event.id, { publish_status: nextStatus });
      if (updated) {
        setEvents((prev) => prev.map((evt) => (evt.id === updated.id ? updated : evt)));
      }
    }
    setEventMsg({ text: `Event marked ${nextStatus}.` });
  };

  const handleDeleteEvent = async (event: EventRecord) => {
    if (
      !window.confirm(
        `Delete "${event.name}"? Its tickets, staff assignments and bookings will also be removed.`
      )
    ) {
      return;
    }
    setEventMsg(null);
    if (tidbActive) {
      const res = await fetch('/api/events', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: event.id }),
      });
      const data = (await res.json()) as { deleted?: string; error?: string };
      if (!res.ok) {
        setEventMsg({ text: data.error || 'Failed to delete event.', isError: true });
        return;
      }
      setTickets((prev) => prev.filter((t) => t.event_id !== event.id));
      setAssignments((prev) => prev.filter((a) => a.event_id !== event.id));
      setBookings((prev) => prev.filter((b) => b.event_id !== event.id));
    } else {
      removeDemoEvent(event.id);
      setTickets((prev) => prev.filter((t) => t.event_id !== event.id));
      setAssignments((prev) => prev.filter((a) => a.event_id !== event.id));
    }
    setEvents((prev) => prev.filter((evt) => evt.id !== event.id));
    if (editingEventId === event.id) resetEventForm();
    setEventMsg({ text: 'Event deleted.' });
  };

  // ---- Assignments --------------------------------------------------------
  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    setAssignMsg(null);
    if (!assignEventId) {
      setAssignMsg({ text: 'Create or select an event first.', isError: true });
      return;
    }
    if (!staffEmail.trim()) {
      setAssignMsg({ text: 'Enter the staff member email.', isError: true });
      return;
    }

    if (tidbActive) {
      const res = await fetch('/api/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: assignEventId,
          staff_email: staffEmail.trim(),
          role: staffRole,
        }),
      });
      const data = (await res.json()) as { assignment?: AssignmentRecord; error?: string };
      if (!res.ok || !data.assignment) {
        setAssignMsg({ text: data.error || 'Failed to assign staff.', isError: true });
        return;
      }
      setAssignments((prev) => [data.assignment!, ...prev]);
    } else {
      const created = addDemoAssignment(assignEventId, staffEmail, staffRole);
      setAssignments((prev) => [created, ...prev]);
    }

    setStaffEmail('');
    setAssignMsg({ text: 'Assigned to event.' });
  };

  const handleRemoveAssignment = async (id: string) => {
    if (tidbActive) {
      const res = await fetch(`/api/assignments/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setAssignMsg({ text: data.error || 'Failed to remove assignment.', isError: true });
        return;
      }
    } else {
      removeDemoAssignment(id);
    }
    setAssignments((prev) => prev.filter((a) => a.id !== id));
  };

  // ---- Tickets ------------------------------------------------------------
  const handleTicketStatus = async (id: string, status: TicketStatus) => {
    setTicketMsg(null);
    if (tidbActive) {
      try {
        const res = await fetch('/api/tickets', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, status }),
        });
        const raw = await res.text();
        let data: { ticket?: TicketRecord; error?: string } = {};
        try {
          data = raw ? (JSON.parse(raw) as typeof data) : {};
        } catch {
          /* response was not JSON */
        }
        if (!res.ok || !data.ticket) {
          const body = raw ? raw.replace(/\s+/g, ' ').slice(0, 200) : '(empty body)';
          setTicketMsg({
            text:
              data.error ||
              `Update failed: HTTP ${res.status}${res.redirected ? ' (redirected to ' + res.url + ')' : ''} — ${body}`,
            isError: true,
          });
          return;
        }
        setTickets((prev) => prev.map((t) => (t.id === id ? data.ticket! : t)));
        setTicketMsg({ text: `Ticket marked ${status}.` });
      } catch (err) {
        setTicketMsg({
          text: `Request failed to send: ${err instanceof Error ? err.message : 'unknown error'}`,
          isError: true,
        });
      }
    } else {
      const updated = updateDemoTicketStatus(id, status);
      if (updated) {
        setTickets((prev) => prev.map((t) => (t.id === id ? updated : t)));
      } else {
        setTicketMsg({ text: 'Ticket not found in local demo data.', isError: true });
      }
    }
  };

  const handleDeleteTicket = async (id: string) => {
    setTicketMsg(null);
    if (tidbActive) {
      try {
        const res = await fetch('/api/tickets', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        });
        const raw = await res.text();
        let data: { deleted?: string; error?: string } = {};
        try {
          data = raw ? (JSON.parse(raw) as typeof data) : {};
        } catch {
          /* response was not JSON */
        }
        if (!res.ok) {
          setTicketMsg({ text: data.error || `Delete failed: HTTP ${res.status}`, isError: true });
          return;
        }
      } catch (err) {
        setTicketMsg({
          text: `Request failed to send: ${err instanceof Error ? err.message : 'unknown error'}`,
          isError: true,
        });
        return;
      }
    } else {
      removeDemoTicket(id);
    }
    setTickets((prev) => prev.filter((t) => t.id !== id));
    setTicketMsg({ text: 'Ticket deleted.' });
  };

  // ---- Bookings (payment verification) ------------------------------------
  const handleBookingStatus = async (id: string, status: BookingStatus, reviewNote?: string) => {
    setBookingMsg(null);
    const res = await fetch('/api/bookings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status, review_note: reviewNote }),
    });
    const data = (await res.json()) as {
      booking?: BookingRecord;
      ticket?: TicketRecord;
      error?: string;
    };
    if (!res.ok || !data.booking) {
      setBookingMsg({ text: data.error || 'Could not update booking.', isError: true });
      return;
    }
    setBookings((prev) => prev.map((b) => (b.id === id ? data.booking! : b)));
    if (data.ticket) {
      setTickets((prev) => [data.ticket!, ...prev]);
      setOpenTicketBookingId(id);
      setBookingMsg({ text: `Ticket ${data.ticket.code} issued.` });
    } else {
      setBookingMsg({ text: `Booking marked ${BOOKING_STATUS_LABELS[status]}.` });
    }
  };

  const handleRejectBooking = (booking: BookingRecord) => {
    const note = window.prompt('Reason for rejection (optional):') || '';
    void handleBookingStatus(booking.id, 'rejected', note);
  };

  const handleDeleteBooking = async (id: string) => {
    setBookingMsg(null);
    const res = await fetch('/api/bookings', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const data = (await res.json()) as { deleted?: string; error?: string };
    if (!res.ok) {
      setBookingMsg({ text: data.error || 'Could not delete booking.', isError: true });
      return;
    }
    setBookings((prev) => prev.filter((b) => b.id !== id));
    setBookingMsg({ text: 'Booking deleted.' });
  };

  const handleUpdateUser = async (id: string, patch: { role?: Role; active?: boolean }) => {
    setUserMsg(null);
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { user?: ManagedUser; error?: string };
    if (!res.ok || !data.user) {
      setUserMsg({ text: data.error || 'Could not update user.', isError: true });
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === id ? data.user! : u)));
    setUserMsg({ text: `Updated ${data.user.email}.` });
  };

  const handleDeleteUser = async (user: ManagedUser) => {
    if (!window.confirm(`Delete the login for ${user.email}? This cannot be undone.`)) return;
    setUserMsg(null);
    const res = await fetch(`/api/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' });
    const data = (await res.json()) as { deleted?: string; error?: string };
    if (!res.ok) {
      setUserMsg({ text: data.error || 'Could not delete user.', isError: true });
      return;
    }
    setUsers((prev) => prev.filter((u) => u.id !== user.id));
    setUserMsg({ text: `Deleted ${user.email}.` });
  };

  const visibleBookings =
    bookingFilter === 'all' ? bookings : bookings.filter((b) => b.status === bookingFilter);

  return (
    <main className="dashboard-page wide">
      <TopBar
        title="Admin"
        links={[
          { href: '/admin', label: 'Dashboard' },
          { href: '/admin/tickets', label: 'Generate ticket' },
          { href: '/events', label: 'Public page' },
        ]}
      />

      <p className="stats-line">
        Signed in as {currentUser ? `${currentUser.email} (${currentUser.role})` : 'unknown'}
      </p>

      <p className="stats-line">
        {counts.total} tickets: {counts.pending} pending, {counts.approved} approved, {counts.used}{' '}
        used, {counts.rejected} rejected · {bookings.length} bookings
      </p>

      {/* ---------------------------------------------------------------- */}
      <section className="glass-card">
        <div className="card-header-row">
          <h2 className="card-title">Upcoming events</h2>
          {editingEventId && (
            <button type="button" className="btn-sm" onClick={resetEventForm}>
              + New event
            </button>
          )}
        </div>

        <form className="form-stack" id="event-form" onSubmit={handleSaveEvent}>
          <p className="field-label-hint">
            {editingEventId ? 'Editing event — changes go live on the public page.' : 'Create a new event.'}
          </p>
          <input
            className="field-input"
            type="text"
            placeholder="Event name"
            value={eventForm.name}
            onChange={(e) => updateForm({ name: e.target.value })}
            required
          />
          <textarea
            className="field-input field-textarea"
            placeholder="Event description / details"
            rows={3}
            value={eventForm.description}
            onChange={(e) => updateForm({ description: e.target.value })}
          />
          <div className="form-row">
            <label className="field-label">
              Event date
              <input
                className="field-input"
                type="date"
                value={eventForm.eventDate}
                onChange={(e) => updateForm({ eventDate: e.target.value })}
                required
              />
            </label>
            <label className="field-label">
              Starting time
              <input
                className="field-input"
                type="time"
                value={eventForm.eventTime}
                onChange={(e) => updateForm({ eventTime: e.target.value })}
              />
            </label>
          </div>
          <div className="form-row">
            <input
              className="field-input"
              type="text"
              placeholder="Venue / location"
              value={eventForm.venue}
              onChange={(e) => updateForm({ venue: e.target.value })}
              required
            />
            <label className="field-label">
              Booking deadline
              <input
                className="field-input"
                type="date"
                value={eventForm.bookingDeadline}
                onChange={(e) => updateForm({ bookingDeadline: e.target.value })}
              />
            </label>
          </div>

          <div className="tier-editor">
            <span className="field-label-hint">Ticket prices (add one row per type)</span>
            {eventForm.priceTiers.map((tier, index) => (
              <div className="form-row tier-row" key={index}>
                <input
                  className="field-input"
                  type="text"
                  placeholder="Ticket name (e.g. General)"
                  value={tier.name}
                  onChange={(e) =>
                    updateForm({
                      priceTiers: eventForm.priceTiers.map((t, i) =>
                        i === index ? { ...t, name: e.target.value } : t
                      ),
                    })
                  }
                />
                <input
                  className="field-input"
                  type="number"
                  min={0}
                  placeholder="Price (Rs)"
                  value={tier.price}
                  onChange={(e) =>
                    updateForm({
                      priceTiers: eventForm.priceTiers.map((t, i) =>
                        i === index ? { ...t, price: Number(e.target.value) || 0 } : t
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  className="btn-sm reject"
                  onClick={() =>
                    updateForm({
                      priceTiers:
                        eventForm.priceTiers.length > 1
                          ? eventForm.priceTiers.filter((_, i) => i !== index)
                          : eventForm.priceTiers,
                    })
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn-sm"
              onClick={() => updateForm({ priceTiers: [...eventForm.priceTiers, { name: '', price: 0 }] })}
            >
              + Add price tier
            </button>
          </div>

          <textarea
            className="field-input field-textarea"
            placeholder="Payment details shown to customers (bank / JazzCash / Easypaisa account etc.)"
            rows={3}
            value={eventForm.paymentDetails}
            onChange={(e) => updateForm({ paymentDetails: e.target.value })}
          />

          <div className="form-row">
            <label className="field-label">
              Event poster
              <input
                className="field-input"
                type="file"
                accept="image/*"
                onChange={(e) => handleImageUpload(e.target.files?.[0], 'poster')}
              />
            </label>
            <label className="field-label">
              Ticket design
              <input
                className="field-input"
                type="file"
                accept="image/*"
                onChange={(e) => handleImageUpload(e.target.files?.[0], 'ticketDesign')}
              />
            </label>
          </div>
          <div className="upload-previews">
            {eventForm.poster && (
              <figure className="upload-thumb">
                <img src={eventForm.poster} alt="Poster preview" />
                <figcaption>{posterName || 'Poster'}</figcaption>
              </figure>
            )}
            {eventForm.ticketDesign && (
              <figure className="upload-thumb">
                <img src={eventForm.ticketDesign} alt="Ticket design preview" />
                <figcaption>{designName || 'Ticket design'}</figcaption>
              </figure>
            )}
          </div>

          <label className="field-label">
            Publish status
            <select
              className="field-select"
              value={eventForm.publishStatus}
              onChange={(e) => updateForm({ publishStatus: e.target.value as PublishStatus })}
            >
              <option value="draft">Draft (hidden)</option>
              <option value="published">Published (live)</option>
            </select>
          </label>

          <button type="submit" className="btn-primary">
            {editingEventId ? 'Save changes' : 'Create event'}
          </button>
        </form>

        {eventMsg && (
          <div className={`feedback ${eventMsg.isError ? 'error' : 'success'}`}>{eventMsg.text}</div>
        )}

        {events.length > 0 && (
          <div className="list-stack" style={{ marginTop: 16 }}>
            {events.map((evt) => (
              <div className="list-item" key={evt.id}>
                <div className="item-main">
                  <span className="item-title">
                    {evt.name}{' '}
                    <span className={`badge ${evt.publish_status === 'published' ? 'approved' : 'pending'}`}>
                      {evt.publish_status}
                    </span>
                  </span>
                  <span className="item-meta">
                    {formatDisplayDate(evt.event_date)}
                    {evt.event_time ? ` · ${evt.event_time}` : ''} · {evt.venue}
                    {evt.price_tiers.length > 0
                      ? ` · ${evt.price_tiers.map((t) => `${t.name} Rs${t.price}`).join(', ')}`
                      : ''}
                  </span>
                </div>
                <div className="item-actions">
                  <button type="button" className="btn-sm" onClick={() => handleStartEditEvent(evt)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={`btn-sm ${evt.publish_status === 'published' ? 'reject' : 'approve'}`}
                    onClick={() => handleTogglePublish(evt)}
                  >
                    {evt.publish_status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    className="btn-sm reject"
                    onClick={() => handleDeleteEvent(evt)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="glass-card">
        <div className="card-header-row">
          <h2 className="card-title">Payments &amp; bookings</h2>
        </div>

        <div className="filter-tabs">
          <button
            type="button"
            className={`filter-tab ${bookingFilter === 'all' ? 'active' : ''}`}
            onClick={() => setBookingFilter('all')}
          >
            All ({bookings.length})
          </button>
          {BOOKING_STATUS_FLOW.map((status) => {
            const count = bookings.filter((b) => b.status === status).length;
            return (
              <button
                type="button"
                key={status}
                className={`filter-tab ${bookingFilter === status ? 'active' : ''}`}
                onClick={() => setBookingFilter(status)}
              >
                {BOOKING_STATUS_LABELS[status]} ({count})
              </button>
            );
          })}
        </div>

        {!tidbActive ? (
          <p className="empty-note">Payment verification requires the database to be configured.</p>
        ) : visibleBookings.length === 0 ? (
          <p className="empty-note">No bookings in this view yet.</p>
        ) : (
          <div className="list-stack">
            {visibleBookings.map((booking) => {
              const evt = eventMap.get(booking.event_id);
              const ticket = booking.ticket_id ? ticketMap.get(booking.ticket_id) : undefined;
              return (
                <div className="booking-card" key={booking.id}>
                  <div className="booking-head">
                    <div className="item-main">
                      <span className="item-title">
                        {booking.guest_name}{' '}
                        <span className={`badge status-${booking.status}`}>
                          {BOOKING_STATUS_LABELS[booking.status]}
                        </span>
                      </span>
                      <span className="item-meta">
                        {evt?.name || 'Event'} · {booking.price_tier} · Rs {booking.amount} ·{' '}
                        {booking.persons} pax
                      </span>
                      <span className="item-meta">
                        {booking.contact || 'No contact'} · Ref: {booking.payment_reference || '—'} ·{' '}
                        {formatDisplayDate(booking.created_at.slice(0, 10))}
                      </span>
                      {booking.review_note && (
                        <span className="item-meta">Note: {booking.review_note}</span>
                      )}
                    </div>
                    {booking.payment_proof ? (
                      <img
                        className="proof-thumb"
                        src={booking.payment_proof}
                        alt="Payment proof"
                        onClick={() => setLightboxSrc(booking.payment_proof)}
                      />
                    ) : (
                      <span className="item-meta">No screenshot</span>
                    )}
                  </div>

                  <div className="item-actions">
                    {(booking.status === 'payment_pending' || booking.status === 'under_verification') && (
                      <button
                        type="button"
                        className="btn-sm approve"
                        onClick={() => handleBookingStatus(booking.id, 'payment_approved')}
                      >
                        Approve payment
                      </button>
                    )}
                    {booking.status !== 'rejected' && booking.status !== 'ticket_issued' && (
                      <button
                        type="button"
                        className="btn-sm reject"
                        onClick={() => handleRejectBooking(booking)}
                      >
                        Reject
                      </button>
                    )}
                    {booking.status === 'payment_approved' && (
                      <button
                        type="button"
                        className="btn-sm used"
                        onClick={() => handleBookingStatus(booking.id, 'ticket_issued')}
                      >
                        Issue ticket
                      </button>
                    )}
                    {booking.ticket_id && (
                      <button
                        type="button"
                        className="btn-sm"
                        onClick={() =>
                          setOpenTicketBookingId((prev) => (prev === booking.id ? null : booking.id))
                        }
                      >
                        {openTicketBookingId === booking.id ? 'Hide ticket' : 'View ticket'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-sm reject"
                      onClick={() => handleDeleteBooking(booking.id)}
                    >
                      Delete
                    </button>
                  </div>

                  {openTicketBookingId === booking.id && ticket && (
                    <div className="issued-ticket">
                      <TicketCard
                        code={ticket.code}
                        ticketNo={ticket.ticket_no}
                        eventId={ticket.event_id}
                        guestName={ticket.guest_name}
                        status={ticket.status}
                        designUrl={evt?.ticket_design || undefined}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {bookingMsg && (
          <div className={`feedback ${bookingMsg.isError ? 'error' : 'success'}`}>
            {bookingMsg.text}
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="glass-card">
        <div className="card-header-row">
          <h2 className="card-title">Tickets</h2>
          <Link href="/admin/tickets" className="btn-sm">
            Generate ticket
          </Link>
        </div>

        {loading ? (
          <p className="empty-note">Loading tickets...</p>
        ) : tickets.length === 0 ? (
          <p className="empty-note">
            No tickets yet. Use the Generate ticket page or approve a booking.
          </p>
        ) : (
          <div className="list-stack">
            {tickets.map((ticket) => {
              const evt = eventMap.get(ticket.event_id);
              return (
                <div className="list-item" key={ticket.id}>
                  <div className="item-main">
                    <span className="item-title">
                      #{ticket.ticket_no || 0} · {ticket.guest_name}{' '}
                      <span className={`badge ${ticket.status}`}>{ticket.status}</span>
                    </span>
                    <span className="item-meta">
                      {ticket.code} · {evt?.name || 'Event'}
                      {ticket.contact ? ` · ${ticket.contact}` : ''}
                    </span>
                  </div>
                  <div className="item-actions">
                    {ticket.status !== 'approved' && ticket.status !== 'used' && (
                      <button
                        type="button"
                        className="btn-sm approve"
                        onClick={() => handleTicketStatus(ticket.id, 'approved')}
                      >
                        Approve
                      </button>
                    )}
                    {ticket.status === 'approved' && (
                      <button
                        type="button"
                        className="btn-sm used"
                        onClick={() => handleTicketStatus(ticket.id, 'used')}
                      >
                        Mark used
                      </button>
                    )}
                    {ticket.status !== 'rejected' && ticket.status !== 'used' && (
                      <button
                        type="button"
                        className="btn-sm reject"
                        onClick={() => handleTicketStatus(ticket.id, 'rejected')}
                      >
                        Reject
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-sm reject"
                      onClick={() => handleDeleteTicket(ticket.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {ticketMsg && (
          <div className={`feedback ${ticketMsg.isError ? 'error' : 'success'}`}>
            {ticketMsg.text}
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="glass-card">
        <h2 className="card-title">Assign to event</h2>
        <form className="form-stack" onSubmit={handleAssign}>
          <select
            className="field-select"
            aria-label="Select event"
            value={assignEventId}
            onChange={(e) => setAssignEventId(e.target.value)}
          >
            {events.length === 0 ? (
              <option value="">No events yet</option>
            ) : (
              events.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.name} — {formatDisplayDate(evt.event_date)} ({evt.venue})
                </option>
              ))
            )}
          </select>

          <div className="form-row">
            <input
              className="field-input"
              type="email"
              placeholder="Staff email"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
            />
            <select
              className="field-select"
              aria-label="Staff role"
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value as Role)}
            >
              <option value="scanner">Scanner</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <button type="submit" className="btn-primary" disabled={events.length === 0}>
            Assign staff
          </button>
        </form>

        {assignMsg && (
          <div className={`feedback ${assignMsg.isError ? 'error' : 'success'}`}>
            {assignMsg.text}
          </div>
        )}

        {assignments.length > 0 && (
          <div className="list-stack" style={{ marginTop: 16 }}>
            {assignments.map((asg) => {
              const evt = eventMap.get(asg.event_id);
              return (
                <div className="list-item" key={asg.id}>
                  <div className="item-main">
                    <span className="item-title">{asg.staff_email}</span>
                    <span className="item-meta">
                      {asg.role.toUpperCase()} · {evt?.name || 'Event'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-sm reject"
                    onClick={() => handleRemoveAssignment(asg.id)}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {tidbActive && (
        <section className="glass-card">
          <h2 className="card-title">Users</h2>
          {users.length === 0 ? (
            <p className="empty-note">No registered users found.</p>
          ) : (
            <div className="list-stack">
              {users.map((u) => (
                <div className="list-item" key={u.id}>
                  <div className="item-main">
                    <span className="item-title">
                      {u.full_name || u.email}{' '}
                      <span className={`badge ${u.active ? 'approved' : 'rejected'}`}>
                        {u.active ? 'active' : 'inactive'}
                      </span>
                    </span>
                    <span className="item-meta">{u.email}</span>
                  </div>
                  <div className="item-actions">
                    <select
                      className="field-select"
                      aria-label={`Role for ${u.email}`}
                      style={{ width: 'auto', padding: '6px 10px', fontSize: '0.82rem' }}
                      value={u.role}
                      onChange={(e) => handleUpdateUser(u.id, { role: e.target.value as Role })}
                    >
                      <option value="admin">Admin</option>
                      <option value="scanner">Scanner</option>
                    </select>
                    <button
                      type="button"
                      className={`btn-sm ${u.active ? 'reject' : 'approve'}`}
                      onClick={() => handleUpdateUser(u.id, { active: !u.active })}
                    >
                      {u.active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      className="btn-sm reject"
                      onClick={() => handleDeleteUser(u)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {userMsg && (
            <div className={`feedback ${userMsg.isError ? 'error' : 'success'}`}>
              {userMsg.text}
            </div>
          )}
        </section>
      )}

      {lightboxSrc && (
        <div className="lightbox" onClick={() => setLightboxSrc(null)} role="presentation">
          <img src={lightboxSrc} alt="Payment proof" />
        </div>
      )}
    </main>
  );
}
