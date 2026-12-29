'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  BOOKING_STATUS_LABELS,
  formatDisplayDate,
  type BookingStatus,
  type EventRecord,
} from '@/lib/store';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function PublicEventsPage() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedEvent, setSelectedEvent] = useState<EventRecord | null>(null);
  const [guestName, setGuestName] = useState('');
  const [contact, setContact] = useState('');
  const [persons, setPersons] = useState('1');
  const [tierName, setTierName] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [proof, setProof] = useState('');
  const [proofName, setProofName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [submitted, setSubmitted] = useState<{ id: string; status: BookingStatus } | null>(null);

  const [lookupId, setLookupId] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    status: BookingStatus;
    guestName: string;
    priceTier: string;
    amount: number;
    reviewNote: string;
    ticketCode?: string;
  } | null>(null);
  const [lookupMsg, setLookupMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    fetch('/api/public/events')
      .then((res) => res.json())
      .then((data: { configured?: boolean; events?: EventRecord[] }) => {
        setConfigured(Boolean(data.configured));
        setEvents(data.events || []);
      })
      .catch(() => setConfigured(false))
      .finally(() => setLoading(false));
  }, []);

  const openBooking = (event: EventRecord) => {
    setSelectedEvent(event);
    setTierName(event.price_tiers[0]?.name || '');
    setGuestName('');
    setContact('');
    setPersons('1');
    setPaymentReference('');
    setProof('');
    setProofName('');
    setFormMsg(null);
    setSubmitted(null);
    window.setTimeout(() => {
      document.getElementById('booking-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleProofChange = async (file: File | undefined) => {
    if (!file) {
      setProof('');
      setProofName('');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormMsg({ text: 'Screenshot must be smaller than 2MB.', isError: true });
      return;
    }
    setFormMsg(null);
    const dataUrl = await readFileAsDataUrl(file);
    setProof(dataUrl);
    setProofName(file.name);
  };

  const selectedTier = selectedEvent?.price_tiers.find((t) => t.name === tierName);
  const totalAmount = (selectedTier?.price || 0) * (Number(persons) || 1);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setFormMsg(null);
    if (!guestName.trim()) {
      setFormMsg({ text: 'Please enter your full name.', isError: true });
      return;
    }
    if (!contact.trim()) {
      setFormMsg({ text: 'Please enter a phone number or email.', isError: true });
      return;
    }
    if (!selectedTier) {
      setFormMsg({ text: 'Please choose a ticket type.', isError: true });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: selectedEvent.id,
          guest_name: guestName.trim(),
          contact: contact.trim(),
          persons: Number(persons) || 1,
          price_tier: selectedTier.name,
          payment_reference: paymentReference.trim(),
          payment_proof: proof,
        }),
      });
      const data = (await res.json()) as {
        booking?: { id: string; status: BookingStatus };
        error?: string;
      };
      if (!res.ok || !data.booking) {
        setFormMsg({ text: data.error || 'Could not submit booking.', isError: true });
        return;
      }
      setSubmitted({ id: data.booking.id, status: data.booking.status });
      setFormMsg({
        text: proof
          ? 'Booking submitted. Your payment is under verification — keep your reference id safe.'
          : 'Booking started. Upload your payment screenshot to send it for verification.',
      });
    } catch (err) {
      setFormMsg({ text: err instanceof Error ? err.message : 'Network error.', isError: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setLookupMsg(null);
    setLookupResult(null);
    const id = lookupId.trim();
    if (!id) {
      setLookupMsg({ text: 'Enter your booking reference.', isError: true });
      return;
    }
    const res = await fetch(`/api/public/bookings?id=${encodeURIComponent(id)}`);
    const data = (await res.json()) as {
      booking?: {
        status: BookingStatus;
        guest_name: string;
        price_tier: string;
        amount: number;
        review_note: string;
      };
      ticket?: { code: string } | null;
      error?: string;
    };
    if (!res.ok || !data.booking) {
      setLookupMsg({ text: data.error || 'Booking not found.', isError: true });
      return;
    }
    setLookupResult({
      status: data.booking.status,
      guestName: data.booking.guest_name,
      priceTier: data.booking.price_tier,
      amount: data.booking.amount,
      reviewNote: data.booking.review_note,
      ticketCode: data.ticket?.code,
    });
  };

  return (
    <main className="public-page">
      <header className="public-topbar">
        <div>
          <h1 className="brand-title">KALAKARI</h1>
          <p className="brand-subtitle" style={{ margin: 0 }}>
            Upcoming events &amp; online booking
          </p>
        </div>
        <Link href="/" className="btn-outline">
          Staff sign in
        </Link>
      </header>

      {loading ? (
        <p className="empty-note">Loading events...</p>
      ) : configured === false ? (
        <section className="glass-card">
          <h2 className="card-title">Booking not available</h2>
          <p className="empty-note">
            Online booking needs the database to be configured (TiDB). Once configured, published
            events will appear here automatically.
          </p>
        </section>
      ) : (
        <>
          <section>
            <h2 className="section-heading">Upcoming events</h2>
            {events.length === 0 ? (
              <p className="empty-note">No published events yet. Please check back soon.</p>
            ) : (
              <div className="event-grid">
                {events.map((event) => {
                  const closed =
                    event.booking_deadline &&
                    new Date().toISOString().slice(0, 10) > event.booking_deadline;
                  return (
                    <article className="event-card" key={event.id}>
                      {event.poster ? (
                        <img className="event-poster" src={event.poster} alt={event.name} />
                      ) : (
                        <div className="event-poster event-poster-placeholder">KALAKARI</div>
                      )}
                      <div className="event-card-body">
                        <h3 className="event-title">{event.name}</h3>
                        <p className="event-meta">
                          {formatDisplayDate(event.event_date)}
                          {event.event_time ? ` · ${event.event_time}` : ''}
                          {event.venue ? ` · ${event.venue}` : ''}
                        </p>
                        {event.description && <p className="event-desc">{event.description}</p>}
                        {event.price_tiers.length > 0 && (
                          <div className="tier-list">
                            {event.price_tiers.map((tier) => (
                              <span className="tier-chip" key={tier.name}>
                                {tier.name} <strong>Rs {tier.price}</strong>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="event-card-footer">
                          <span className="item-meta">
                            {event.booking_deadline
                              ? `Book by ${formatDisplayDate(event.booking_deadline)}`
                              : 'Booking open'}
                          </span>
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ width: 'auto' }}
                            disabled={Boolean(closed) || event.price_tiers.length === 0}
                            onClick={() => openBooking(event)}
                          >
                            {closed ? 'Booking closed' : 'Book now'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {selectedEvent && (
            <section className="glass-card" id="booking-panel">
              <h2 className="card-title">Book: {selectedEvent.name}</h2>

              {selectedEvent.payment_details && (
                <div className="payment-box">
                  <strong>Payment details</strong>
                  <pre>{selectedEvent.payment_details}</pre>
                </div>
              )}

              <form className="form-stack" onSubmit={handleSubmit}>
                <div className="form-row">
                  <select
                    className="field-select"
                    aria-label="Ticket type"
                    value={tierName}
                    onChange={(e) => setTierName(e.target.value)}
                    required
                  >
                    <option value="">Select ticket type</option>
                    {selectedEvent.price_tiers.map((tier) => (
                      <option key={tier.name} value={tier.name}>
                        {tier.name} — Rs {tier.price}
                      </option>
                    ))}
                  </select>
                  <input
                    className="field-input"
                    type="number"
                    min={1}
                    aria-label="Number of persons"
                    value={persons}
                    onChange={(e) => setPersons(e.target.value)}
                  />
                </div>

                <input
                  className="field-input"
                  type="text"
                  placeholder="Full name"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  required
                />
                <div className="form-row">
                  <input
                    className="field-input"
                    type="text"
                    placeholder="Phone or email"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    required
                  />
                </div>

                <input
                  className="field-input"
                  type="text"
                  placeholder="Payment reference / transaction ID"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                />

                <label className="field-label">
                  Payment screenshot
                  <input
                    className="field-input"
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleProofChange(e.target.files?.[0])}
                  />
                </label>

                {proof && (
                  <div className="proof-preview">
                    <img src={proof} alt="Payment proof preview" />
                    <span className="item-meta">{proofName}</span>
                  </div>
                )}

                <p className="amount-line">
                  Total payable: <strong>Rs {totalAmount}</strong>
                </p>

                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? 'Submitting...' : 'Submit booking'}
                </button>
              </form>

              {formMsg && (
                <div className={`feedback ${formMsg.isError ? 'error' : 'success'}`}>
                  {formMsg.text}
                </div>
              )}

              {submitted && (
                <div className="reference-box">
                  <strong>Reference id</strong>
                  <code>{submitted.id}</code>
                  <span className={`badge status-${submitted.status}`}>
                    {BOOKING_STATUS_LABELS[submitted.status]}
                  </span>
                  <p className="item-meta">
                    Save this id — use it below to check your booking status any time.
                  </p>
                </div>
              )}
            </section>
          )}

          <section className="glass-card">
            <h2 className="card-title">Check booking status</h2>
            <form className="form-row" onSubmit={handleLookup}>
              <input
                className="field-input"
                type="text"
                placeholder="Enter your booking reference id"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
              />
              <button type="submit" className="btn-outline" style={{ flex: '0 0 auto' }}>
                Check
              </button>
            </form>
            {lookupMsg && (
              <div className={`feedback ${lookupMsg.isError ? 'error' : ''}`}>{lookupMsg.text}</div>
            )}
            {lookupResult && (
              <div className="reference-box">
                <span className={`badge status-${lookupResult.status}`}>
                  {BOOKING_STATUS_LABELS[lookupResult.status]}
                </span>
                <p className="item-meta">
                  {lookupResult.guestName} · {lookupResult.priceTier} · Rs {lookupResult.amount}
                </p>
                {lookupResult.reviewNote && (
                  <p className="item-meta">Note: {lookupResult.reviewNote}</p>
                )}
                {lookupResult.ticketCode && (
                  <p className="item-meta">
                    Ticket issued — code <strong>{lookupResult.ticketCode}</strong>
                  </p>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
