import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { PublishMessage } from '@cockpit/protocol';

interface Participant {
  id: string;
  name: string;
  organization: string;
  joinedAt: string;
}

interface IncidentMessage {
  id: string;
  participantId: string;
  participantName: string;
  text: string;
  createdAt: string;
}

interface Incident {
  id: string;
  inviteCode: string;
  title: string;
  location: string;
  status: 'active' | 'ended';
  ownerId: string;
  createdAt: string;
  endedAt?: string;
  participants: Participant[];
  messages: IncidentMessage[];
  events: Array<{ type: string; detail: string; at: string }>;
}

const incidents = new Map<string, Incident>();

export function createIncidentRouter(
  publish: (message: PublishMessage) => void
) {
  const router = Router();

  function emit(incident: Incident, type: string, detail: string) {
    const event = { type, detail, at: new Date().toISOString() };
    incident.events.push(event);
    publish({
      topic: `incident:${incident.id}`,
      payload: { type: 'incident:update', incident },
    });
  }

  router.post('/', (req, res) => {
    const title = String(req.body?.title ?? '').trim();
    const location = String(req.body?.location ?? '').trim();
    const ownerName = String(req.body?.ownerName ?? '').trim();

    if (!title || !ownerName) {
      return res.status(400).json({
        error: 'Incident title and owner name are required.',
      });
    }

    const owner: Participant = {
      id: randomUUID(),
      name: ownerName,
      organization: 'Incident command',
      joinedAt: new Date().toISOString(),
    };

    const incident: Incident = {
      id: randomUUID(),
      inviteCode: randomUUID(),
      title,
      location,
      status: 'active',
      ownerId: owner.id,
      createdAt: new Date().toISOString(),
      participants: [owner],
      messages: [],
      events: [],
    };

    incidents.set(incident.id, incident);
    emit(incident, 'incident.created', `${ownerName} created the incident`);

    res.status(201).json({
      incident,
      ownerId: owner.id,
      inviteCode: incident.inviteCode,
    });
  });

  router.get('/:id', (req, res) => {
    const incident = incidents.get(String(req.params.id));

    if (!incident) {
      return res.status(404).json({ error: 'Incident not found.' });
    }

    res.json({ incident });
  });

  router.post('/:id/join', (req, res) => {
    const incident = incidents.get(String(req.params.id));

    if (!incident) {
      return res.status(404).json({ error: 'Incident not found.' });
    }

    if (incident.status !== 'active') {
      return res.status(409).json({ error: 'This incident has ended.' });
    }

    const inviteCode = String(req.body?.inviteCode ?? '');
    const name = String(req.body?.name ?? '').trim();
    const organization = String(req.body?.organization ?? '').trim();

    if (inviteCode !== incident.inviteCode) {
      return res.status(403).json({ error: 'Invalid invitation code.' });
    }

    if (!name) {
      return res.status(400).json({ error: 'Participant name is required.' });
    }

    const participant: Participant = {
      id: randomUUID(),
      name,
      organization: organization || 'Unspecified',
      joinedAt: new Date().toISOString(),
    };

    incident.participants.push(participant);
    emit(incident, 'participant.joined', `${name} joined the incident`);

    res.status(201).json({ incident, participant });
  });

  router.post('/:id/messages', (req, res) => {
    const incident = incidents.get(String(req.params.id));

    if (!incident) {
      return res.status(404).json({ error: 'Incident not found.' });
    }

    if (incident.status !== 'active') {
      return res.status(409).json({ error: 'Incident is read-only.' });
    }

    const participantId = String(req.body?.participantId ?? '');
    const text = String(req.body?.text ?? '').trim();
    const participant = incident.participants.find(
      p => p.id === participantId
    );

    if (!participant) {
      return res.status(403).json({ error: 'Participant not found.' });
    }

    if (!text) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const message: IncidentMessage = {
      id: randomUUID(),
      participantId,
      participantName: participant.name,
      text,
      createdAt: new Date().toISOString(),
    };

    incident.messages.push(message);
    emit(incident, 'message.sent', `${participant.name}: ${text}`);

    res.status(201).json({ message });
  });

  router.post('/:id/end', (req, res) => {
    const incident = incidents.get(String(req.params.id));

    if (!incident) {
      return res.status(404).json({ error: 'Incident not found.' });
    }

    if (String(req.body?.ownerId ?? '') !== incident.ownerId) {
      return res.status(403).json({ error: 'Only the incident owner can end it.' });
    }

    if (incident.status === 'ended') {
      return res.status(409).json({ error: 'Incident already ended.' });
    }

    incident.status = 'ended';
    incident.endedAt = new Date().toISOString();
    emit(incident, 'incident.ended', 'Incident has been closed');

    res.json({ incident });
  });

  return router;
}
