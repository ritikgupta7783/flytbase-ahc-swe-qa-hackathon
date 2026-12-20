import { useEffect, useState } from 'react';
import { config } from '../config';

type Participant = {
  id: string;
  name: string;
  organization: string;
  joinedAt: string;
};

type Incident = {
  id: string;
  inviteCode: string;
  title: string;
  location: string;
  status: 'active' | 'ended';
  ownerId: string;
  createdAt: string;
  endedAt?: string;
  participants: Participant[];
  messages: {
    id: string;
    participantName: string;
    text: string;
    createdAt: string;
  }[];
  events: { type: string; detail: string; at: string }[];
};

const panel: React.CSSProperties = {
  padding: 14, margin: '12px 0', border: '1px solid #334155',
  borderRadius: 10, background: '#111827', color: '#e5e7eb',
  fontSize: 13
};

const field: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: 9, margin: '5px 0 9px',
  borderRadius: 6, border: '1px solid #475569', background: '#0f172a',
  color: '#fff'
};

const button: React.CSSProperties = {
  padding: '8px 11px', margin: '4px 5px 4px 0', border: 0,
  borderRadius: 6, background: '#0891b2', color: 'white',
  cursor: 'pointer', fontWeight: 600
};

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`${config.apiUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || `Request failed (${response.status})`);
  return data as T;
}

export function IncidentPanel() {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [ownerId, setOwnerId] = useState('');
  const [participantId, setParticipantId] = useState('');
  const [name, setName] = useState('Ritik');
  const [organization, setOrganization] = useState('Incident command');
  const [title, setTitle] = useState('New Emergency Incident');
  const [location, setLocation] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(false); }
  }

  async function refresh(id: string) {
    const result = await request<{ incident: Incident }>(`/api/incidents/${id}`);
    setIncident(current =>
      current && JSON.stringify(current) === JSON.stringify(result.incident)
        ? current
        : result.incident
    );
  }

  useEffect(() => {
    if (!incident || incident.status !== 'active') return;
    const timer = window.setInterval(() => {
      refresh(incident.id).catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [incident?.id, incident?.status]);

  const start = () => run(async () => {
    const result = await request<{ incident: Incident; ownerId: string; inviteCode: string }>(
      '/api/incidents', 'POST', { title, location, ownerName: name }
    );
    setIncident(result.incident);
    setOwnerId(result.ownerId);
    setParticipantId(result.ownerId);
    setInviteCode(result.inviteCode);
  });

  const join = () => run(async () => {
    if (!incident && !inviteCode.trim()) throw new Error('Enter an invitation code.');
    const code = inviteCode.trim();
    const id = incident?.id;
    if (!id) throw new Error('To join, first open an incident using its incident ID below.');
    const result = await request<{ incident: Incident; participant: Participant }>(
      `/api/incidents/${id}/join`, 'POST',
      { inviteCode: code, name, organization }
    );
    setIncident(result.incident);
    setParticipantId(result.participant.id);
    setOwnerId('');
  });

  const sendMessage = () => run(async () => {
    if (!incident || !participantId) throw new Error('Join the incident first.');
    await request(`/api/incidents/${incident.id}/messages`, 'POST', {
      participantId, text: message
    });
    setMessage('');
    await refresh(incident.id);
  });

  const end = () => run(async () => {
    if (!incident || !ownerId) throw new Error('Only the incident owner can end it.');
    const result = await request<{ incident: Incident }>(
      `/api/incidents/${incident.id}/end`, 'POST', { ownerId }
    );
    setIncident(result.incident);
  });

  return (
    <section style={panel}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 15 }}>🚨 Incident Response</strong>
        <span style={{
          color: incident?.status === 'active' ? '#4ade80' : '#94a3b8',
          fontWeight: 700
        }}>{incident ? incident.status.toUpperCase() : 'NO INCIDENT'}</span>
      </div>

      {!incident && <>
        <label>Incident title</label>
        <input style={field} value={title} onChange={e => setTitle(e.target.value)} />
        <label>Incident location</label>
        <input style={field} value={location} onChange={e => setLocation(e.target.value)} placeholder="Enter incident location" />
        <label>Your name</label>
        <input style={field} value={name} onChange={e => setName(e.target.value)} />
        <button style={button} disabled={busy} onClick={start}>＋ Start incident</button>
        <p style={{ color: '#94a3b8', marginBottom: 4 }}>To join an existing incident, enter its incident ID and invitation code.</p>
        <input style={field} placeholder="Incident ID" id="join-incident-id" />
        <input style={field} placeholder="Invitation code" value={inviteCode} onChange={e => setInviteCode(e.target.value)} />
        <input style={field} placeholder="Organization" value={organization} onChange={e => setOrganization(e.target.value)} />
        <button style={button} disabled={busy} onClick={() => {
          const id = (document.getElementById('join-incident-id') as HTMLInputElement)?.value.trim();
          if (!id) { setError('Enter the incident ID.'); return; }
          void run(async () => {
            const result = await request<{ incident: Incident; participant: Participant }>(
              `/api/incidents/${id}/join`, 'POST',
              { inviteCode: inviteCode.trim(), name, organization }
            );
            setIncident(result.incident);
            setParticipantId(result.participant.id);
          });
        }}>Join incident</button>
      </>}

      {incident && <>
        <div style={{ marginTop: 12, lineHeight: 1.7 }}>
          <strong>{incident.title}</strong>
          <div style={{ color: '#94a3b8' }}>{incident.location || 'Location not specified'}</div>
          <small>Incident ID: {incident.id}</small>
        </div>

        {ownerId && incident.status === 'active' && (
          <div style={{ background: '#0f172a', padding: 9, borderRadius: 6, marginTop: 10 }}>
            <strong>Invitation code</strong>
            <div style={{ color: '#67e8f9', overflowWrap: 'anywhere' }}>{incident.inviteCode}</div>
            <button style={button} onClick={() => navigator.clipboard?.writeText(incident.inviteCode)}>Copy code</button>
          </div>
        )}

        <h4>Responders ({incident.participants.length})</h4>
        {incident.participants.map(p => (
          <div key={p.id} style={{ padding: '5px 0', borderBottom: '1px solid #334155' }}>
            <strong>{p.name}</strong>
            <div style={{ color: '#94a3b8' }}>{p.organization}</div>
          </div>
        ))}

        <h4>Incident communication</h4>
        <div style={{ maxHeight: 150, overflowY: 'auto', background: '#0f172a', padding: 8, borderRadius: 6 }}>
          {incident.messages.length === 0 ? <span style={{ color: '#94a3b8' }}>No messages yet.</span> :
            incident.messages.map(m => (
              <div key={m.id} style={{ marginBottom: 9 }}>
                <strong>{m.participantName}</strong>
                <div>{m.text}</div>
                <small style={{ color: '#94a3b8' }}>{new Date(m.createdAt).toLocaleTimeString()}</small>
              </div>
            ))}
        </div>

        {incident.status === 'active' && participantId && <>
          <input style={field} value={message} onChange={e => setMessage(e.target.value)} placeholder="Send an incident update..." />
          <button style={button} disabled={busy || !message.trim()} onClick={sendMessage}>Send update</button>
        </>}

        <h4>Activity history</h4>
        <div style={{ maxHeight: 120, overflowY: 'auto' }}>
          {incident.events.map((event, i) => (
            <div key={`${event.at}-${i}`} style={{ padding: '4px 0', color: '#cbd5e1' }}>
              <small style={{ color: '#94a3b8' }}>{new Date(event.at).toLocaleTimeString()} · </small>
              {event.detail}
            </div>
          ))}
        </div>

        {ownerId && incident.status === 'active' &&
          <button style={{ ...button, background: '#b91c1c', marginTop: 12 }} disabled={busy} onClick={end}>End incident</button>}
        {incident.status === 'ended' && <p style={{ color: '#fca5a5' }}>Incident closed. Live updates are disabled.</p>}
        <button style={{ ...button, background: '#475569' }} onClick={() => {
          setIncident(null); setOwnerId(''); setParticipantId(''); setInviteCode('');
        }}>Close panel / open another</button>
      </>}

      {error && <p role="alert" style={{ color: '#fca5a5', overflowWrap: 'anywhere' }}>{error}</p>}
      {busy && <small style={{ color: '#94a3b8' }}>Working...</small>}
    </section>
  );
}

