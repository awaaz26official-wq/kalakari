'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import TopBar from '@/components/TopBar';
import TicketCard from '@/components/TicketCard';
import {
  formatDisplayDate,
  getDemoState,
  updateDemoTicketStatus,
  type EventRecord,
  type TicketRecord,
} from '@/lib/store';

export default function ScannerPage() {
  const [tidbActive, setTidbActive] = useState(false);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [previewTicket, setPreviewTicket] = useState<TicketRecord | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<{ text: string; tone: 'success' | 'error' | 'info' } | null>(
    null
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const processingRef = useRef(false);

  const loadData = async () => {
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
      const evtList = evtData.events || [];
      const tktList = tktData.tickets || [];
      setEvents(evtList);
      setTickets(tktList);
      if (!selectedEventId && evtList.length > 0) setSelectedEventId(evtList[0].id);
      if (!previewTicket && tktList.length > 0) setPreviewTicket(tktList[0]);
      return;
    }

    setTidbActive(false);
    const demo = getDemoState();
    setEvents(demo.events);
    setTickets(demo.tickets);
    if (!selectedEventId && demo.events.length > 0) setSelectedEventId(demo.events[0].id);
    if (!previewTicket && demo.tickets.length > 0) setPreviewTicket(demo.tickets[0]);
  };

  useEffect(() => {
    loadData();
    return () => {
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the ticket list in sync with what the admin has issued/approved.
  const refreshTickets = useCallback(async () => {
    try {
      if (!tidbActive) {
        setTickets(getDemoState().tickets);
        return;
      }
      const res = await fetch('/api/tickets', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { tickets?: TicketRecord[] };
      const list = data.tickets || [];
      setTickets(list);
      setPreviewTicket((prev) => (prev ? list.find((t) => t.id === prev.id) ?? prev : prev));
    } catch {
      // ignore refresh errors — the list simply stays as-is
    }
  }, [tidbActive]);

  useEffect(() => {
    const onFocus = () => {
      void refreshTickets();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refreshTickets]);

  const verifyCode = async (rawValue: string) => {
    let code = rawValue.trim();
    try {
      const parsed = JSON.parse(rawValue) as { code?: string };
      if (parsed.code) code = parsed.code.trim();
    } catch {
      // Plain ticket code string
    }

    if (!code) return;

    let ticket: TicketRecord | null = null;

    if (tidbActive) {
      const res = await fetch(`/api/tickets/verify?code=${encodeURIComponent(code)}`);
      if (res.ok) {
        const data = (await res.json()) as { ticket?: TicketRecord | null };
        ticket = data.ticket || null;
      }
    } else {
      ticket =
        getDemoState().tickets.find((t) => t.code.toUpperCase() === code.toUpperCase()) || null;
    }

    if (!ticket) {
      setResult({ text: `Ticket "${code}" not found.`, tone: 'error' });
      return;
    }

    setPreviewTicket(ticket);

    if (selectedEventId && ticket.event_id !== selectedEventId) {
      setResult({
        text: `Wrong event for ticket ${ticket.code} (${ticket.guest_name}).`,
        tone: 'error',
      });
      return;
    }

    if (ticket.status === 'pending') {
      setResult({
        text: `${ticket.guest_name} (${ticket.code}) is still pending approval.`,
        tone: 'error',
      });
      return;
    }

    if (ticket.status === 'rejected') {
      setResult({ text: `${ticket.guest_name} (${ticket.code}) was rejected.`, tone: 'error' });
      return;
    }

    if (ticket.status === 'used') {
      setResult({
        text: `Already scanned! ${ticket.guest_name} (${ticket.code}) was already used.`,
        tone: 'error',
      });
      return;
    }

    if (tidbActive) {
      const res = await fetch('/api/tickets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ticket.id, status: 'used' }),
      });
      const data = (await res.json()) as { ticket?: TicketRecord; error?: string };
      if (!res.ok || !data.ticket) {
        setResult({
          text: data.error || 'Ticket could not be marked as used.',
          tone: 'error',
        });
        return;
      }
      setPreviewTicket(data.ticket);
      setTickets((prev) => prev.map((t) => (t.id === data.ticket!.id ? data.ticket! : t)));
    } else {
      const updated = updateDemoTicketStatus(ticket.id, 'used');
      if (updated) {
        setPreviewTicket(updated);
        setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      }
    }

    setResult({
      text: `Entry allowed — ${ticket.guest_name} (${ticket.code}) marked as used.`,
      tone: 'success',
    });
  };

  const handleToggleCamera = async () => {
    if (scanning) {
      controlsRef.current?.stop();
      controlsRef.current = null;
      setScanning(false);
      return;
    }

    if (!videoRef.current) return;
    setResult({ text: 'Point the camera at a ticket QR code.', tone: 'info' });

    try {
      const reader = new BrowserMultiFormatReader();
      setScanning(true);
      controlsRef.current = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        async (res) => {
          // The decoder can fire several times for one QR; process only once.
          if (!res || processingRef.current) return;
          processingRef.current = true;
          controlsRef.current?.stop();
          controlsRef.current = null;
          setScanning(false);
          try {
            await verifyCode(res.getText());
          } finally {
            processingRef.current = false;
          }
        }
      );
    } catch (err) {
      setScanning(false);
      setResult({
        text:
          err instanceof Error
            ? `Camera unavailable: ${err.message}`
            : 'Camera unavailable (requires HTTPS or localhost).',
        tone: 'error',
      });
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await verifyCode(manualCode);
    setManualCode('');
  };

  const activeCode = previewTicket?.code || 'KLK-HIKE27';
  const activeEventId = previewTicket?.event_id || selectedEventId || undefined;

  return (
    <main className="dashboard-page wide">
      <TopBar title="Scanner" />

      <section className="glass-card">
        <div className="card-header-row">
          <h2 className="card-title">Ticket pass</h2>
          <div className="item-actions">
            {tickets.length > 0 && (
              <select
                className="field-select"
                aria-label="Select ticket to preview"
                style={{ maxWidth: 260, padding: '8px 12px', fontSize: '0.88rem' }}
                value={previewTicket?.id || ''}
                onChange={(e) => {
                  const found = tickets.find((t) => t.id === e.target.value) || null;
                  setPreviewTicket(found);
                }}
              >
                {tickets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.guest_name} ({t.code})
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="btn-sm" onClick={() => void refreshTickets()}>
              Refresh
            </button>
          </div>
        </div>

        <TicketCard
          code={activeCode}
          eventId={activeEventId}
          guestName={previewTicket?.guest_name || 'HIKE X Scavenger Hunt (Preview)'}
          status={previewTicket?.status}
        />
      </section>

      <section className="glass-card">
        <h2 className="card-title">Verify ticket</h2>
        <div className="form-stack">
          <select
            className="field-select"
            aria-label="Event to scan"
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
          >
            {events.length === 0 ? (
              <option value="">All events</option>
            ) : (
              events.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.name} — {formatDisplayDate(evt.event_date)}
                </option>
              ))
            )}
          </select>

          <button type="button" className="btn-primary" onClick={handleToggleCamera}>
            {scanning ? 'Stop camera scanner' : 'Start camera scanner'}
          </button>

          <video
            ref={videoRef}
            className="scanner-video"
            style={{ display: scanning ? 'block' : 'none' }}
            muted
            playsInline
          />

          <form className="form-row" onSubmit={handleManualSubmit}>
            <input
              className="field-input"
              type="text"
              placeholder="Or enter ticket code (e.g. KLK-...)"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
            <button type="submit" className="btn-outline" style={{ flex: '0 0 auto' }}>
              Check
            </button>
          </form>
        </div>

        {result && (
          <div
            className={`feedback ${
              result.tone === 'error' ? 'error' : result.tone === 'success' ? 'success' : ''
            }`}
          >
            {result.text}
          </div>
        )}
      </section>
    </main>
  );
}
