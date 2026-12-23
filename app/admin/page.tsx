'use client';

import { useEffect, useState, type FormEvent } from 'react';
import TopBar from '@/components/TopBar';
import {
  addDemoAssignment,
  addDemoEvent,
  formatDisplayDate,
  getDemoState,
  removeDemoAssignment,
  removeDemoTicket,
  updateDemoTicketStatus,
  type AssignmentRecord,
  type EventRecord,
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

export default function AdminPage() {
  const [tidbActive, setTidbActive] = useState(false);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [userMsg, setUserMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [ticketMsg, setTicketMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const [eventName, setEventName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [venue, setVenue] = useState('');

  const [assignEventId, setAssignEventId] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<Role>('scanner');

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
        const [evtRes, tktRes, asgRes, usrRes] = await Promise.all([
          fetch('/api/events'),
          fetch('/api/tickets'),
          fetch('/api/assignments'),
          fetch('/api/users'),
        ]);
        const evtData = (await evtRes.json()) as { events?: EventRecord[] };
        const tktData = (await tktRes.json()) as { tickets?: TicketRecord[] };
        const asgData = (await asgRes.json()) as { assignments?: AssignmentRecord[] };
        const usrData = usrRes.ok ? ((await usrRes.json()) as { users?: ManagedUser[] }) : { users: [] };
        const loadedEvents = evtData.events || [];
        setEvents(loadedEvents);
        setTickets(tktData.tickets || []);
        setAssignments(asgData.assignments || []);
        setUsers(usrData.users || []);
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

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    setEventMsg(null);
    if (!eventName.trim() || !eventDate || !venue.trim()) {
      setEventMsg({ text: 'Please fill in event name, date, and venue.', isError: true });
      return;
    }

    if (tidbActive) {
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: eventName.trim(),
          event_date: eventDate,
          venue: venue.trim(),
        }),
      });
      const data = (await res.json()) as { event?: EventRecord; error?: string };
      if (!res.ok || !data.event) {
        setEventMsg({ text: data.error || 'Failed to create event.', isError: true });
        return;
      }
      setEvents((prev) => [data.event!, ...prev]);
      if (!assignEventId) setAssignEventId(data.event.id);
    } else {
      const created = addDemoEvent(eventName, eventDate, venue);
      setEvents((prev) => [created, ...prev]);
      if (!assignEventId) setAssignEventId(created.id);
    }

    setEventName('');
    setEventDate('');
    setVenue('');
    setEventMsg({ text: 'Event created.' });
  };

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

  return (
    <main className="dashboard-page">
      <TopBar title="Admin" />

      <p className="stats-line">
        Signed in as {currentUser ? `${currentUser.email} (${currentUser.role})` : 'unknown'}
      </p>

      <p className="stats-line">
        {counts.total} tickets: {counts.pending} pending, {counts.approved} approved, {counts.used}{' '}
        used, {counts.rejected} rejected
      </p>

      <section className="glass-card">
        <div className="card-header-row">
          <h2 className="card-title">Tickets</h2>
        </div>

        {loading ? (
          <p className="empty-note">Loading tickets...</p>
        ) : tickets.length === 0 ? (
          <p className="empty-note">No tickets yet. Issue tickets from the Focal tab.</p>
        ) : (
          <div className="list-stack">
            {tickets.map((ticket) => {
              const evt = eventMap.get(ticket.event_id);
              return (
                <div className="list-item" key={ticket.id}>
                  <div className="item-main">
                    <span className="item-title">
                      {ticket.guest_name}{' '}
                      <span className={`badge ${ticket.status}`}>{ticket.status}</span>
                    </span>
                    <span className="item-meta">
                      {ticket.code} · {evt?.name || 'Event'} · {ticket.contact || 'No contact'} ·{' '}
                      {ticket.persons} pax{ticket.cnic ? ` · CNIC ${ticket.cnic}` : ''}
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

      <section className="glass-card">
        <h2 className="card-title">New event</h2>
        <form className="form-stack" onSubmit={handleCreateEvent}>
          <input
            className="field-input"
            type="text"
            placeholder="Event name"
            value={eventName}
            onChange={(e) => setEventName(e.target.value)}
            required
          />
          <input
            className="field-input"
            type="date"
            aria-label="Event date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            required
          />
          <input
            className="field-input"
            type="text"
            placeholder="Venue"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            required
          />
          <button type="submit" className="btn-primary">
            Create event
          </button>
        </form>
        {eventMsg && (
          <div className={`feedback ${eventMsg.isError ? 'error' : 'success'}`}>
            {eventMsg.text}
          </div>
        )}
      </section>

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
              <option value="focal">Focal</option>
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
                      <option value="focal">Focal</option>
                      <option value="scanner">Scanner</option>
                    </select>
                    <button
                      type="button"
                      className={`btn-sm ${u.active ? 'reject' : 'approve'}`}
                      onClick={() => handleUpdateUser(u.id, { active: !u.active })}
                    >
                      {u.active ? 'Disable' : 'Enable'}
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
    </main>
  );
}
