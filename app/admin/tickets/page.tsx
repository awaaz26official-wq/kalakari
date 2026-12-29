'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import TopBar from '@/components/TopBar';
import TicketCard from '@/components/TicketCard';
import {
  addDemoTicket,
  formatDisplayDate,
  getDemoState,
  type EventRecord,
  type TicketRecord,
} from '@/lib/store';

const TOP_LINKS = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/tickets', label: 'Generate ticket' },
  { href: '/events', label: 'Public page' },
];

export default function AdminTicketsPage() {
  const [tidbActive, setTidbActive] = useState(false);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [eventId, setEventId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [contact, setContact] = useState('');
  const [msg, setMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<TicketRecord | null>(null);

  const loadData = async () => {
    const meRes = await fetch('/api/auth/me');
    const me = (await meRes.json()) as { configured?: boolean };

    if (me.configured) {
      setTidbActive(true);
      const [evtRes, tktRes] = await Promise.all([fetch('/api/events'), fetch('/api/tickets')]);
      const evtData = (await evtRes.json()) as { events?: EventRecord[] };
      const tktData = (await tktRes.json()) as { tickets?: TicketRecord[] };
      const loadedEvents = evtData.events || [];
      setEvents(loadedEvents);
      setTickets(tktData.tickets || []);
      if (loadedEvents.length > 0) setEventId((prev) => prev || loadedEvents[0].id);
      return;
    }

    setTidbActive(false);
    const demo = getDemoState();
    setEvents(demo.events);
    setTickets(demo.tickets);
    if (demo.events.length > 0) setEventId((prev) => prev || demo.events[0].id);
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const eventMap = new Map(events.map((e) => [e.id, e]));

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!eventId) {
      setMsg({ text: 'Create an event first, then generate a ticket.', isError: true });
      return;
    }
    if (!guestName.trim()) {
      setMsg({ text: 'Enter the guest name.', isError: true });
      return;
    }

    let created: TicketRecord | null = null;

    if (tidbActive) {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId,
          guest_name: guestName.trim(),
          contact: contact.trim(),
        }),
      });
      const data = (await res.json()) as { ticket?: TicketRecord; error?: string };
      if (!res.ok || !data.ticket) {
        setMsg({ text: data.error || 'Could not create ticket.', isError: true });
        return;
      }
      created = data.ticket;
    } else {
      created = addDemoTicket(eventId, guestName, contact, '', 1, 'approved');
    }

    setTickets((prev) => [created!, ...prev]);
    setSelectedTicket(created);
    setGuestName('');
    setContact('');
    setMsg({ text: `Ticket #${created.ticket_no || 0} generated (QR ready).` });
  };

  const activeDesign = selectedTicket
    ? eventMap.get(selectedTicket.event_id)?.ticket_design || undefined
    : undefined;

  return (
    <main className="dashboard-page wide">
      <TopBar title="Generate ticket" links={TOP_LINKS} />

      <p className="stats-line">
        {tidbActive
          ? 'Tickets created here are approved and scannable immediately.'
          : 'Demo mode — generated tickets are stored in this browser only.'}
      </p>

      <section className="glass-card">
        <h2 className="card-title">New ticket</h2>
        <form className="form-stack" onSubmit={handleGenerate}>
          <select
            className="field-select"
            aria-label="Select event"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
          >
            {events.length === 0 ? (
              <option value="">No events yet (create one in the dashboard)</option>
            ) : (
              events.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.name} — {formatDisplayDate(evt.event_date)} ({evt.venue})
                </option>
              ))
            )}
          </select>
          <input
            className="field-input"
            type="text"
            placeholder="Guest full name"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            required
          />
          <input
            className="field-input"
            type="text"
            placeholder="Phone or email (optional)"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={events.length === 0}>
            Generate ticket
          </button>
        </form>

        {msg && <div className={`feedback ${msg.isError ? 'error' : 'success'}`}>{msg.text}</div>}
      </section>

      {selectedTicket && (
        <section className="glass-card">
          <h2 className="card-title">Ticket preview</h2>
          <TicketCard
            code={selectedTicket.code}
            ticketNo={selectedTicket.ticket_no}
            eventId={selectedTicket.event_id}
            guestName={selectedTicket.guest_name}
            status={selectedTicket.status}
            designUrl={activeDesign}
          />
        </section>
      )}

      <section className="glass-card">
        <h2 className="card-title">Generated tickets</h2>
        {tickets.length === 0 ? (
          <p className="empty-note">No tickets yet.</p>
        ) : (
          <div className="list-stack">
            {tickets.map((t) => (
              <div className="list-item" key={t.id}>
                <div className="item-main">
                  <span className="item-title">
                    #{t.ticket_no || 0} · {t.guest_name}{' '}
                    <span className={`badge ${t.status}`}>{t.status}</span>
                  </span>
                  <span className="item-meta">
                    {t.code} · {eventMap.get(t.event_id)?.name || 'Event'}
                    {t.contact ? ` · ${t.contact}` : ''}
                  </span>
                </div>
                <div className="item-actions">
                  <button type="button" className="btn-sm" onClick={() => setSelectedTicket(t)}>
                    Show ticket
                  </button>
                  <Link href="/admin" className="btn-sm">
                    Back
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
