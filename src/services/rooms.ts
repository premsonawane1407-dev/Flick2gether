export type RoomPrivacy = 'private';

export type RoomSummary = {
  id: string;
  roomCode: string;
  name: string;
  privacy: RoomPrivacy;
  maxParticipants: number;
  allowCodeJoin: boolean;
  requiresApproval: boolean;
  status?: 'lobby' | 'active' | 'ended' | 'expired';
  createdAt: string;
  expiresAt?: string;
  endedAt?: string;
  endReason?: 'host' | 'expired';
  reopenedAt?: string;
};

export type LobbyParticipant = {
  id: string;
  displayName: string;
  role: 'host' | 'guest';
  cameraEnabled: boolean;
  microphoneEnabled: boolean;
  ready: boolean;
  connection: 'connected';
};

export type LobbyAccess = { type: 'host' | 'invite' | 'code'; credential: string };

export type LobbyState = {
  room: RoomSummary;
  viewerRole: 'host' | 'guest';
  participants: LobbyParticipant[];
  participant: LobbyParticipant;
  participantToken?: string;
  participantAdmission?: 'pending' | 'admitted' | 'rejected';
  pendingRequests?: AdmissionRequest[];
};

export type AdmissionRequest = {
  participantId: string;
  displayName: string;
  requestedAt: string;
};

export type AdmissionSnapshot = {
  room: RoomSummary;
  participants: LobbyParticipant[];
  pendingRequests: AdmissionRequest[];
};

export type WaitingRoomState = {
  room: RoomSummary;
  participant: { id: string; displayName: string; admission: 'pending' | 'admitted' | 'rejected' };
  host: { displayName: string } | null;
  participantCount: number;
  serverTime: string;
};

export type EndedRoomState = {
  room: RoomSummary;
  viewerRole: 'host' | 'guest';
  hostName: string | null;
  canRejoin: boolean;
  serverTime: string;
};

export type SharedPlayback = {
  sourceId: string | null;
  status: 'paused' | 'playing';
  position: number;
  updatedAt: string;
  revision: number;
};

export type RoomMessage = {
  id: string;
  participantId: string;
  displayName: string;
  text: string;
  createdAt: string;
};

export type RoomReaction = {
  id: string;
  participantId: string;
  displayName: string;
  emoji: string;
  createdAt: string;
};

export type TheaterState = {
  room: RoomSummary;
  viewerRole: 'host' | 'guest';
  participant: LobbyParticipant;
  participants: LobbyParticipant[];
  playback: SharedPlayback;
  messages: RoomMessage[];
  reactions: RoomReaction[];
  pendingRequests?: AdmissionRequest[];
  serverTime: string;
};

export type TheaterAction =
  | { type: 'start' | 'heartbeat' | 'leave' | 'end' }
  | { type: 'source'; sourceId: string }
  | { type: 'settings'; maxParticipants: number; allowCodeJoin: boolean; requiresApproval: boolean }
  | { type: 'play' | 'pause' | 'seek'; position: number }
  | { type: 'chat'; text: string }
  | { type: 'reaction'; emoji: string };

export type CreatedRoom = {
  room: RoomSummary;
  invitationUrl: string;
  roomPath: string;
};

async function readResponse<T>(response: Response): Promise<T> {
  const body = await response.text();
  let payload: unknown;
  try {
    payload = body ? JSON.parse(body) as unknown : {};
  } catch {
    const message = `The room service returned a non-JSON response (HTTP ${response.status}). Make sure this deployment includes the /api/rooms backend; a static page host alone cannot create rooms.`;
    throw new Error(message);
  }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string'
      ? payload.message
      : 'The room service could not complete that request.';
    throw new Error(message);
  }
  return payload as T;
}

export async function createRoom(input: {
  roomName: string;
  privacy: RoomPrivacy;
  maxParticipants: number;
  allowCodeJoin: boolean;
  requiresApproval: boolean;
}): Promise<CreatedRoom> {
  const response = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return readResponse<CreatedRoom>(response);
}

export async function getRoom(roomId: string, invitationToken: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ invite: invitationToken });
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}?${query.toString()}`, { signal });
  return readResponse<{ room: RoomSummary }>(response);
}

export async function getRoomByCode(roomCode: string, signal?: AbortSignal) {
  const response = await fetch(`/api/rooms/code/${encodeURIComponent(roomCode.trim().toUpperCase())}`, { signal });
  return readResponse<{ room: RoomSummary }>(response);
}

export async function getLobby(roomId: string, access: LobbyAccess, signal?: AbortSignal, participantToken?: string) {
  const query = new URLSearchParams({ [access.type]: access.credential });
  if (participantToken) query.set('participantToken', participantToken);
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/lobby?${query.toString()}`, { signal });
  return readResponse<Omit<LobbyState, 'participant' | 'participantToken'>>(response);
}

export async function getWaitingRoom(roomId: string, access: LobbyAccess, participantToken: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ [access.type]: access.credential, participantToken });
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/waiting?${query.toString()}`, { signal });
  return readResponse<WaitingRoomState>(response);
}

export async function updateWaitingRoom(input: {
  roomId: string;
  access: LobbyAccess;
  participantToken: string;
  action: 'heartbeat' | 'retry';
  signal?: AbortSignal;
}) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(input.roomId)}/waiting`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: input.signal,
    body: JSON.stringify({ role: input.access.type, credential: input.access.credential, participantToken: input.participantToken, action: input.action }),
  });
  return readResponse<WaitingRoomState>(response);
}

export async function updateAdmission(input: {
  roomId: string;
  credential: string;
  participantId: string;
  action: 'admit' | 'reject';
  signal?: AbortSignal;
}) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(input.roomId)}/admissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: input.signal,
    body: JSON.stringify({ role: 'host', credential: input.credential, participantId: input.participantId, action: input.action }),
  });
  return readResponse<AdmissionSnapshot>(response);
}

export async function getEndedRoom(roomId: string, access: LobbyAccess, signal?: AbortSignal) {
  const query = new URLSearchParams({ [access.type]: access.credential });
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/ended?${query.toString()}`, { signal });
  return readResponse<EndedRoomState>(response);
}

export async function reopenRoom(input: { roomId: string; credential: string; signal?: AbortSignal }) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(input.roomId)}/reopen`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: input.signal,
    body: JSON.stringify({ role: 'host', credential: input.credential }),
  });
  return readResponse<{ room: RoomSummary }>(response);
}

export async function validateRoomRejoin(input: { roomId: string; access: LobbyAccess; signal?: AbortSignal }) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(input.roomId)}/rejoin`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: input.signal,
    body: JSON.stringify({ role: input.access.type, credential: input.access.credential }),
  });
  return readResponse<{ room: RoomSummary }>(response);
}

export async function updateLobbyParticipant(input: {
  roomId: string;
  access: LobbyAccess;
  participantToken?: string;
  displayName: string;
  cameraEnabled: boolean;
  microphoneEnabled: boolean;
  ready: boolean;
  signal?: AbortSignal;
}) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(input.roomId)}/lobby`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: input.signal,
    body: JSON.stringify({
      role: input.access.type,
      access: input.access.type,
      credential: input.access.credential,
      participantToken: input.participantToken,
      displayName: input.displayName,
      cameraEnabled: input.cameraEnabled,
      microphoneEnabled: input.microphoneEnabled,
      ready: input.ready,
    }),
  });
  return readResponse<LobbyState>(response);
}

export async function getTheater(roomId: string, access: LobbyAccess, participantToken: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ [access.type]: access.credential, participantToken });
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/theater?${query.toString()}`, { signal });
  return readResponse<TheaterState>(response);
}

export async function updateTheater(input: {
  roomId: string;
  access: LobbyAccess;
  participantToken: string;
  action: TheaterAction;
  signal?: AbortSignal;
}) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(input.roomId)}/theater`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: input.signal,
    body: JSON.stringify({
      role: input.access.type,
      credential: input.access.credential,
      participantToken: input.participantToken,
      action: input.action.type,
      ...input.action,
    }),
  });
  return readResponse<TheaterState>(response);
}

export async function getLiveKitToken(input: {
  roomId: string;
  access: LobbyAccess;
  participantToken: string;
}) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(input.roomId)}/livekit-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      role: input.access.type,
      credential: input.access.credential,
      participantToken: input.participantToken,
    }),
  });
  return readResponse<{ url: string; token: string }>(response);
}
