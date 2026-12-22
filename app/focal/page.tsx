'use client';

import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import TopBar from '@/components/TopBar';
import {
  addDemoTicket,
  formatDisplayDate,
  getDemoState,
  type EventRecord,
  type TicketRecord,
} from '@/lib/store';

export default function FocalPage() {
  const [tidbActive, setTidbActive] = useState(false);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [eventId, setEventId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [contact, setContact] = useState('');
  const [cnic, setCnic] = useState('');
  const [persons, setPersons] = useState('1');
  const [msg, setMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<TicketRecord | null>(null);
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    const load = async () => {
      const meRes = await fetch('/api/auth/me');
      const me = (await meRes.json()) as { configured?: boolean };

      if (me.configured) {
        setTidbActive(true);
        const [evtRes, tktRes] = await Promise.all([
          fetch('/api/events'),
          fetch('/api/tickets'),
        ]);
        const evtData = (await evtRes.json()) as { events?: EventRecord[] };
        const tktData = (await tktRes.json()) as { tickets?: TicketRecord[] };
        const loadedEvents = evtData.events || [];
        setEvents(loadedEvents);
        setTickets(tktData.tickets || []);
        if (loadedEvents.length > 0) setEventId(loadedEvents[0].id);
        return;
      }

      setTidbActive(false);
      const demo = getDemoState();
      setEvents(demo.events);
      setTickets(demo.tickets);
      if (demo.events.length > 0) setEventId(demo.events[0].id);
    };
    load();
  }, []);

  const showQr = async (ticket: TicketRecord) => {
    setSelectedTicket(ticket);
    const payload = JSON.stringify({ code: ticket.code, event_id: ticket.event_id });
    const url = await QRCode.toDataURL(payload, { width: 220, margin: 1 });
    setQrUrl(url);
  };

  const handleIssue = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!eventId) {
      setMsg({ text: 'Create an event in Admin first.', isError: true });
      return;
    }
    if (!guestName.trim()) {
      setMsg({ text: 'Enter the guest name.', isError: true });
      return;
    }

    if (tidbActive) {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId,
          guest_name: guestName.trim(),
          contact: contact.trim(),
          cnic: cnic.trim(),
          persons: Number(persons) || 1,
        }),
      });
      const data = (await res.json()) as { ticket?: TicketRecord; error?: string };
      if (!res.ok || !data.ticket) {
        setMsg({ text: data.error || 'Could not create ticket.', isError: true });
        return;
      }
      setTickets((prev) => [data.ticket!, ...prev]);
      await showQr(data.ticket);
    } else {
      const created = addDemoTicket(eventId, guestName, contact, cnic, Number(persons) || 1, 'pending');
      setTickets((prev) => [created, ...prev]);
      await showQr(created);
    }

    setGuestName('');
    setContact('');
    setCnic('');
    setPersons('1');
    setMsg({ text: 'Ticket issued (pending admin approval).' });
  };

  const eventMap = new Map(events.map((e) => [e.id, e]));

  return (
    <main className="dashboard-page">
      <TopBar title="Focal" />

      <section className="glass-card">
        <h2 className="card-title">Issue ticket</h2>
        <form className="form-stack" onSubmit={handleIssue}>
          <select
            className="field-select"
            aria-label="Select event"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
          >
            {events.length === 0 ? (
              <option value="">No events yet (create one in Admin)</option>
            ) : (
              events.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.name} — {formatDisplayDate(evt.event_date)}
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
            placeholder="Phone or email"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
          <input
            className="field-input"
            type="text"
            placeholder="CNIC (e.g. 42101-1234567-1)"
            value={cnic}
            onChange={(e) => setCnic(e.target.value)}
          />
          <input
            className="field-input"
            type="number"
            min={1}
            placeholder="No. of persons"
            value={persons}
            onChange={(e) => setPersons(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={events.length === 0}>
            Create ticket
          </button>
        </form>

        {msg && <div className={`feedback ${msg.isError ? 'error' : 'success'}`}>{msg.text}</div>}

        {selectedTicket && qrUrl && (
          <div className="qr-preview">
            <img src={qrUrl} alt={`QR code for ${selectedTicket.code}`} />
            <strong>{selectedTicket.guest_name}</strong>
            <span className="item-meta">
              {selectedTicket.code} · {selectedTicket.status.toUpperCase()}
            </span>
          </div>
        )}
      </section>

      <section className="glass-card">
        <h2 className="card-title">Issued tickets</h2>
        {tickets.length === 0 ? (
          <p className="empty-note">No tickets issued yet.</p>
        ) : (
          <div className="list-stack">
            {tickets.map((t) => (
              <div className="list-item" key={t.id}>
                <div className="item-main">
                  <span className="item-title">
                    {t.guest_name} <span className={`badge ${t.status}`}>{t.status}</span>
                  </span>
                  <span className="item-meta">
                    {t.code} · {eventMap.get(t.event_id)?.name || 'Event'} · {t.persons} pax
                    {t.cnic ? ` · CNIC ${t.cnic}` : ''}
                  </span>
                </div>
                <button type="button" className="btn-sm" onClick={() => showQr(t)}>
                  View QR
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
