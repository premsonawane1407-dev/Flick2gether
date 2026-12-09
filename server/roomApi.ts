import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { AccessToken } from 'livekit-server-sdk';
import type { Plugin } from 'vite';

type LobbyParticipantRecord = {
  id: string;
  displayName: string;
  role: 'host' | 'guest';
  cameraEnabled: boolean;
  microphoneEnabled: boolean;
  ready: boolean;
  lastSeenAt: string;
  participantTokenHash?: string;
  admission?: 'pending' | 'admitted' | 'rejected';
  requestedAt?: string;
};

type AdmissionRequest = {
  participantId: string;
  displayName: string;
  requestedAt: string;
};

type PlaybackRecord = {
  sourceId: string | null;
  status: 'paused' | 'playing';
  position: number;
  updatedAt: string;
  revision: number;
};

type RoomMessage = {
  id: string;
  participantId: string;
  displayName: string;
  text: string;
  createdAt: string;
};

type RoomReaction = {
  id: string;
  participantId: string;
  displayName: string;
  emoji: string;
  createdAt: string;
};

type RoomRecord = {
  id: string;
  roomCode: string;
  name: string;
  privacy: 'private';
  maxParticipants: number;
  allowCodeJoin: boolean;
  requiresApproval?: boolean;
  inviteTokenHash: string;
  hostTokenHash: string;
  hostParticipantId: string;
  participants: LobbyParticipantRecord[];
  status: 'lobby' | 'active' | 'ended' | 'expired';
  createdAt: string;
  expiresAt?: string;
  endedAt?: string;
  endReason?: 'host' | 'expired';
  reopenedAt?: string;
  playback?: PlaybackRecord;
  messages?: RoomMessage[];
  reactions?: RoomReaction[];
};

type RequestLike = {
  method?: string;
  url?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
  on: (event: 'data', callback: (chunk: Uint8Array) => void) => RequestLike;
  once: (event: 'end' | 'error', callback: (error?: unknown) => void) => RequestLike;
};

type ResponseLike = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
};

type Next = (error?: Error) => void;
type Middleware = (request: RequestLike, response: ResponseLike, next: Next) => void;

class ApiError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const databasePath = resolve('.local-data/rooms.json');
const capacities = new Set([2, 4, 6, 8, 10]);
const roomCodeAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const previewClips = new Set(['preview-01', 'preview-02', 'preview-03', 'preview-04', 'preview-05']);
const allowedReactions = new Set(['❤️', '😂', '😭', '😮', '👏', '🔥', '🍿']);
let pendingWrite: Promise<void> = Promise.resolve();
let roomApiEnvironment: Record<string, string | undefined> = {};

class SupabaseStorageError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function matchesDigest(value: string, expected: string) {
  const actualBuffer = new TextEncoder().encode(digest(value));
  const expectedBuffer = new TextEncoder().encode(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

function roomStorageMode(): 'local' | 'supabase' {
  const supabaseUrl = roomApiEnvironment.SUPABASE_URL?.trim();
  const secretKey = roomApiEnvironment.SUPABASE_SECRET_KEY?.trim() || roomApiEnvironment.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (supabaseUrl && secretKey) return 'supabase';
  if (supabaseUrl || secretKey || roomApiEnvironment.VERCEL === '1' || roomApiEnvironment.VERCEL_ENV) {
    throw new ApiError('Room storage is not configured. Add SUPABASE_URL and SUPABASE_SECRET_KEY to the Vercel environment, then redeploy.', 503);
  }
  return 'local';
}

function normalizeRoom(record: RoomRecord): RoomRecord {
  const expiresAt = record.expiresAt || new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
  const expired = (record.status === 'lobby' || record.status === 'active') && Date.parse(expiresAt) <= Date.now();
  return {
    ...record,
    participants: Array.isArray(record.participants) ? record.participants.map(participant => ({
      ...participant,
      admission: participant.admission || 'admitted',
    })) : [],
    status: expired ? 'expired' : record.status || 'lobby',
    requiresApproval: record.requiresApproval === true,
    expiresAt,
    endedAt: expired ? expiresAt : record.endedAt,
    endReason: expired ? 'expired' : record.endReason,
    playback: expired ? { ...(record.playback || { sourceId: null, status: 'paused' as const, position: 0, updatedAt: expiresAt, revision: 0 }), status: 'paused' as const, updatedAt: expiresAt } : record.playback || { sourceId: null, status: 'paused', position: 0, updatedAt: new Date().toISOString(), revision: 0 },
    messages: Array.isArray(record.messages) ? record.messages : [],
    reactions: Array.isArray(record.reactions) ? record.reactions : [],
  };
}

function supabaseConfig() {
  const url = roomApiEnvironment.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = roomApiEnvironment.SUPABASE_SECRET_KEY?.trim() || roomApiEnvironment.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new ApiError('Room storage is not configured. Add SUPABASE_URL and SUPABASE_SECRET_KEY to the Vercel environment, then redeploy.', 503);
  return { url, key };
}

async function supabaseRequest(path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) {
  const { url, key } = supabaseConfig();
  const headers: Record<string, string> = { apikey: key, Accept: 'application/json', ...init.headers };
  // New sb_secret keys are sent as apikey only; legacy JWT service-role keys also need Bearer auth.
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  let response: Response;
  try {
    response = await fetch(`${url}/rest/v1/${path}`, { method: init.method || 'GET', headers, body: init.body });
  } catch {
    throw new ApiError('Room storage could not be reached. Check the Supabase URL and Vercel environment variables.', 503);
  }
  const body = await response.text();
  if (!response.ok) {
    if (response.status === 409) throw new SupabaseStorageError(409, body);
    throw new ApiError(`Room storage request failed (${response.status}). Check the Supabase table setup.`, 503);
  }
  if (!body) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new ApiError('Room storage returned an invalid response. Check the Supabase table setup.', 503);
  }
}

async function createSupabaseRoom(room: RoomRecord) {
  await supabaseRequest('flick_rooms', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ id: room.id, room_code: room.roomCode, version: 0, data: room, expires_at: room.expiresAt }),
  });
}

async function getSupabaseRoom(roomId: string): Promise<{ room: RoomRecord; version: number } | null> {
  const params = new URLSearchParams({ id: `eq.${roomId}`, select: 'data,version', limit: '1' });
  const result = await supabaseRequest(`flick_rooms?${params.toString()}`);
  if (!Array.isArray(result)) throw new ApiError('Room storage returned an invalid room record.', 503);
  const row = (result as Array<{ data?: RoomRecord; version?: number }>)[0];
  if (!row?.data || typeof row.version !== 'number') return null;
  return { room: normalizeRoom(row.data), version: row.version };
}

async function replaceSupabaseRoom(room: RoomRecord, expectedVersion: number) {
  const params = new URLSearchParams({ id: `eq.${room.id}`, version: `eq.${expectedVersion}`, select: 'id' });
  const result = await supabaseRequest(`flick_rooms?${params.toString()}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ room_code: room.roomCode, data: room, expires_at: room.expiresAt, version: expectedVersion + 1 }),
  });
  return Array.isArray(result) && result.length > 0;
}

async function readRooms(): Promise<RoomRecord[]> {
  if (roomStorageMode() !== 'local') throw new ApiError('Use a room-specific query when Supabase storage is enabled.', 500);
  try {
    const contents = await readFile(databasePath, 'utf8');
    const parsed: unknown = JSON.parse(contents);
    return Array.isArray(parsed) ? parsed.map(room => normalizeRoom(room as RoomRecord)) : [];
  } catch {
    return [];
  }
}

async function readRoomById(roomId: string): Promise<RoomRecord | null> {
  if (roomStorageMode() === 'supabase') return (await getSupabaseRoom(roomId))?.room || null;
  return (await readRooms()).find(room => room.id === roomId) || null;
}

async function readRoomByCode(roomCode: string): Promise<RoomRecord | null> {
  if (roomStorageMode() === 'supabase') {
    const normalizedCode = roomCode.replace(/-/g, '').toUpperCase();
    const canonicalCode = `${normalizedCode.slice(0, 3)}-${normalizedCode.slice(3)}`;
    const params = new URLSearchParams({ room_code: `eq.${canonicalCode}`, select: 'data', limit: '1' });
    const result = await supabaseRequest(`flick_rooms?${params.toString()}`);
    if (!Array.isArray(result)) throw new ApiError('Room storage returned an invalid room lookup.', 503);
    const row = (result as Array<{ data?: RoomRecord }>)[0];
    return row?.data && typeof row.data === 'object' ? normalizeRoom(row.data) : null;
  }
  return (await readRooms()).find(room => room.roomCode.replace(/-/g, '').toUpperCase() === roomCode.replace(/-/g, '').toUpperCase()) || null;
}

async function saveRooms(rooms: RoomRecord[]) {
  if (roomStorageMode() !== 'local') throw new ApiError('Room changes must use the Supabase transactional update path.', 500);
  await mkdir(dirname(databasePath), { recursive: true });
  await writeFile(databasePath, JSON.stringify(rooms, null, 2), 'utf8');
}

function makeRoomCode() {
  const bytes = randomBytes(6);
  const code = Array.from(bytes, byte => roomCodeAlphabet[byte % roomCodeAlphabet.length]).join('');
  return `${code.slice(0, 3)}-${code.slice(3)}`;
}

function respond(response: ResponseLike, status: number, payload: unknown) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(payload));
}

function getRoomAccess(room: RoomRecord, type: unknown, credential: unknown) {
  if (typeof credential !== 'string' || !credential) return null;
  if (type === 'host' && room.hostTokenHash && matchesDigest(credential, room.hostTokenHash)) return 'host' as const;
  if (type === 'invite' && matchesDigest(credential, room.inviteTokenHash)) return 'guest' as const;
  if (type === 'code' && room.allowCodeJoin && room.roomCode.replace(/-/g, '') === credential.replace(/-/g, '').toUpperCase()) return 'guest' as const;
  return null;
}

function isRoomClosed(room: RoomRecord) {
  return room.status === 'ended' || room.status === 'expired';
}

function activeParticipants(room: RoomRecord) {
  const now = Date.now();
  return room.participants.filter((participant) => now - Date.parse(participant.lastSeenAt) < 30_000);
}

function visibleParticipants(room: RoomRecord) {
  return activeParticipants(room)
    .filter(participant => participant.role === 'host' || participant.admission === 'admitted')
    .map(participantView);
}

function pendingRequests(room: RoomRecord): AdmissionRequest[] {
  return room.participants
    .filter(participant => participant.role === 'guest' && participant.admission === 'pending')
    .map(participant => ({
      participantId: participant.id,
      displayName: participant.displayName,
      requestedAt: participant.requestedAt || participant.lastSeenAt,
    }))
    .sort((left, right) => Date.parse(left.requestedAt) - Date.parse(right.requestedAt));
}

function participantView(participant: LobbyParticipantRecord) {
  return {
    id: participant.id,
    displayName: participant.displayName,
    role: participant.role,
    cameraEnabled: participant.cameraEnabled,
    microphoneEnabled: participant.microphoneEnabled,
    ready: participant.ready,
    connection: 'connected' as const,
  };
}

async function changeRoom<T>(roomId: string, change: (room: RoomRecord) => T | Promise<T>): Promise<T> {
  if (roomStorageMode() === 'supabase') {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const stored = await getSupabaseRoom(roomId);
      if (!stored) throw new ApiError('This room is no longer available.', 404);
      const result = await change(stored.room);
      if (await replaceSupabaseRoom(stored.room, stored.version)) return result;
    }
    throw new ApiError('This room changed at the same time as another request. Please try again.', 409);
  }
  let result!: T;
  const operation = pendingWrite.then(async () => {
    const rooms = await readRooms();
    const room = rooms.find((candidate) => candidate.id === roomId);
    if (!room) throw new ApiError('This room is no longer available.', 404);
    result = await change(room);
    await saveRooms(rooms);
  });
  pendingWrite = operation.then(() => undefined, () => undefined);
  await operation;
  return result;
}

function publicRoom(room: RoomRecord) {
  return {
    id: room.id,
    roomCode: room.roomCode,
    name: room.name,
    privacy: room.privacy,
    maxParticipants: room.maxParticipants,
    allowCodeJoin: room.allowCodeJoin,
    requiresApproval: room.requiresApproval === true,
    status: room.status,
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    endedAt: room.endedAt,
    endReason: room.endReason,
    reopenedAt: room.reopenedAt,
  };
}

function authorizedTheaterParticipant(room: RoomRecord, role: unknown, credential: unknown, token: unknown) {
  const viewerRole = getRoomAccess(room, role, credential);
  if (!viewerRole) throw new ApiError('This room access is invalid. Reopen the link shared by the host.', 403);
  const participant = viewerRole === 'host'
    ? room.participants.find(candidate => candidate.role === 'host')
    : typeof token === 'string' && token
      ? room.participants.find(candidate => candidate.role === 'guest' && candidate.participantTokenHash && matchesDigest(token, candidate.participantTokenHash))
      : undefined;
  if (!participant) throw new ApiError('Join the lobby before entering the screening room.', 403);
  if (viewerRole === 'guest' && participant.admission !== 'admitted') {
    throw new ApiError(participant.admission === 'rejected' ? 'The host could not admit this guest.' : 'Wait for the host to admit you before entering the screening.', 403);
  }
  return { viewerRole, participant };
}

function theaterSnapshot(room: RoomRecord, viewerRole: 'host' | 'guest', participant: LobbyParticipantRecord) {
  return {
    room: publicRoom(room),
    viewerRole,
    participant: participantView(participant),
    participants: visibleParticipants(room),
    playback: room.playback,
    messages: room.messages || [],
    reactions: (room.reactions || []).filter(reaction => Date.now() - Date.parse(reaction.createdAt) < 5_000),
    pendingRequests: viewerRole === 'host' ? pendingRequests(room) : [],
    serverTime: new Date().toISOString(),
  };
}

async function createLiveKitToken(roomId: string, payload: unknown) {
  const liveKitUrl = roomApiEnvironment.LIVEKIT_URL?.trim();
  const apiKey = roomApiEnvironment.LIVEKIT_API_KEY?.trim();
  const apiSecret = roomApiEnvironment.LIVEKIT_API_SECRET?.trim();
  if (!liveKitUrl || !apiKey || !apiSecret) {
    throw new ApiError('Live calls are not configured yet. Add the LiveKit server settings and restart the app.', 503);
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(liveKitUrl);
  } catch {
    throw new ApiError('The LiveKit server URL is invalid.', 503);
  }
  if (parsedUrl.protocol !== 'wss:' && parsedUrl.protocol !== 'https:') {
    throw new ApiError('The LiveKit server URL must use a secure connection.', 503);
  }
  if (!payload || typeof payload !== 'object') throw new ApiError('Room access could not be checked.');
  const values = payload as Record<string, unknown>;
  const role = values.role;
  const credential = values.credential;
  const participantToken = values.participantToken;
  if (role !== 'host' && role !== 'invite' && role !== 'code') throw new ApiError('This room access is invalid.', 403);

  const room = await readRoomById(roomId);
  if (!room) throw new ApiError('This screening room is no longer available.', 404);
  if (room.status !== 'active') {
    throw new ApiError(isRoomClosed(room) ? 'This screening has ended.' : 'The host needs to start the screening before the call can connect.', isRoomClosed(room) ? 410 : 409);
  }
  const { participant } = authorizedTheaterParticipant(room, role, credential, participantToken);
  const accessToken = new AccessToken(apiKey, apiSecret, {
    identity: participant.id,
    name: participant.displayName,
    ttl: '4h',
  });
  accessToken.addGrant({ roomJoin: true, room: room.id, canPublish: true, canSubscribe: true });
  return { url: liveKitUrl, token: await accessToken.toJwt() };
}

async function changeTheater(roomId: string, payload: unknown) {
  if (!payload || typeof payload !== 'object') throw new ApiError('The screening action could not be read.');
  const values = payload as Record<string, unknown>;
  const role = values.role;
  const credential = values.credential;
  const participantToken = values.participantToken;
  const action = values.action;
  return changeRoom(roomId, room => {
    const { viewerRole, participant } = authorizedTheaterParticipant(room, role, credential, participantToken);
    const now = new Date();
    if (action === 'start') {
      if (viewerRole !== 'host') throw new ApiError('Only the host can start this screening.', 403);
      if (isRoomClosed(room)) throw new ApiError('This screening has ended.', 410);
      room.status = 'active';
    } else if (action === 'heartbeat') {
      if (room.status !== 'active') throw new ApiError('This screening is not active.', 409);
      participant.lastSeenAt = now.toISOString();
    } else if (action === 'leave') {
      participant.lastSeenAt = new Date(0).toISOString();
    } else if (action === 'end') {
      if (viewerRole !== 'host') throw new ApiError('Only the host can end this screening.', 403);
      room.status = 'ended';
      room.endReason = 'host';
      room.endedAt = now.toISOString();
      if (room.playback) room.playback = { ...room.playback, status: 'paused', updatedAt: now.toISOString(), revision: room.playback.revision + 1 };
    } else if (action === 'settings') {
      if (viewerRole !== 'host') throw new ApiError('Only the host can change room settings.', 403);
      const maxParticipants = values.maxParticipants;
      const allowCodeJoin = values.allowCodeJoin;
      const requiresApproval = values.requiresApproval;
      if (typeof maxParticipants !== 'number' || !capacities.has(maxParticipants)) throw new ApiError('Choose a room capacity from 2 to 10 people.');
      if (typeof allowCodeJoin !== 'boolean' || typeof requiresApproval !== 'boolean') throw new ApiError('Choose valid guest access settings.');
      const occupiedSeats = activeParticipants(room).filter(candidate => candidate.role === 'guest' && candidate.admission !== 'rejected').length + 1;
      if (maxParticipants < occupiedSeats) throw new ApiError(`At least ${occupiedSeats} seats are already in use.`);
      room.maxParticipants = maxParticipants;
      room.allowCodeJoin = allowCodeJoin;
      room.requiresApproval = requiresApproval;
    } else if (action === 'source') {
      if (viewerRole !== 'host') throw new ApiError('Only the host can choose a screening clip.', 403);
      if (room.status !== 'active') throw new ApiError('Start the screening before choosing a clip.', 409);
      const sourceId = values.sourceId;
      if (typeof sourceId !== 'string' || (!previewClips.has(sourceId) && sourceId !== 'local-file')) throw new ApiError('Choose an available project preview or a local file.');
      room.playback = { sourceId, status: 'paused', position: 0, updatedAt: now.toISOString(), revision: (room.playback?.revision || 0) + 1 };
    } else if (action === 'play' || action === 'pause' || action === 'seek') {
      if (viewerRole !== 'host') throw new ApiError('Playback is controlled by the host.', 403);
      if (room.status !== 'active') throw new ApiError('This screening is not active.', 409);
      if (!room.playback?.sourceId) throw new ApiError('Choose a preview clip before playback.');
      const current = room.playback || { sourceId: null, status: 'paused' as const, position: 0, updatedAt: now.toISOString(), revision: 0 };
      let position = current.position;
      if (typeof values.position === 'number' && Number.isFinite(values.position)) position = Math.max(0, Math.min(86_400, values.position));
      if (action === 'play' && current.status === 'playing') position += Math.max(0, (now.getTime() - Date.parse(current.updatedAt)) / 1000);
      room.playback = { ...current, status: action === 'play' ? 'playing' : 'paused', position, updatedAt: now.toISOString(), revision: current.revision + 1 };
    } else if (action === 'chat') {
      if (room.status !== 'active') throw new ApiError('Chat is available once the screening starts.', 409);
      const message = typeof values.text === 'string' ? values.text.trim() : '';
      if (!message || message.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(message)) throw new ApiError('Write a message under 500 characters.');
      const recent = (room.messages || []).filter(item => item.participantId === participant.id && now.getTime() - Date.parse(item.createdAt) < 2_000);
      if (recent.length >= 4) throw new ApiError('Please wait a moment before sending another message.', 429);
      room.messages = [...(room.messages || []), { id: randomUUID(), participantId: participant.id, displayName: participant.displayName, text: message, createdAt: now.toISOString() }].slice(-100);
    } else if (action === 'reaction') {
      if (room.status !== 'active') throw new ApiError('Reactions are available once the screening starts.', 409);
      const emoji = values.emoji;
      if (typeof emoji !== 'string' || !allowedReactions.has(emoji)) throw new ApiError('Choose a supported reaction.');
      const participantReactions = (room.reactions || []).filter(item => item.participantId === participant.id);
      const latest = participantReactions[participantReactions.length - 1];
      if (latest && now.getTime() - Date.parse(latest.createdAt) < 650) throw new ApiError('Give your last reaction a moment to land.', 429);
      room.reactions = [...(room.reactions || []), { id: randomUUID(), participantId: participant.id, displayName: participant.displayName, emoji, createdAt: now.toISOString() }].slice(-40);
    } else {
      throw new ApiError('That screening action is not supported.');
    }
    return theaterSnapshot(room, viewerRole, participant);
  });
}

async function updateLobbyParticipant(roomId: string, payload: unknown) {
  if (!payload || typeof payload !== 'object') throw new ApiError('Your lobby settings could not be saved.');
  const values = payload as Record<string, unknown>;
  const role = values.role;
  const access = values.access;
  const credential = values.credential;
  const displayName = typeof values.displayName === 'string' ? values.displayName.trim() : '';
  if (!displayName || displayName.length > 32 || /[\u0000-\u001f]/.test(displayName)) throw new ApiError('Enter a name between 1 and 32 characters.');
  if (typeof values.cameraEnabled !== 'boolean' || typeof values.microphoneEnabled !== 'boolean' || typeof values.ready !== 'boolean') throw new ApiError('Your camera, microphone and readiness settings are invalid.');
  const cameraEnabled = values.cameraEnabled as boolean;
  const microphoneEnabled = values.microphoneEnabled as boolean;
  const ready = values.ready as boolean;

  return changeRoom(roomId, (room) => {
    const authorizedRole = getRoomAccess(room, role, credential);
    if (!authorizedRole) throw new ApiError('This room access is invalid. Reopen the link shared by the host.', 403);
    if (isRoomClosed(room)) throw new ApiError('This screening room has ended.', 410);
    const participantToken = typeof values.participantToken === 'string' ? values.participantToken : '';
    let participant = authorizedRole === 'host'
      ? room.participants.find((candidate) => candidate.role === 'host')
      : participantToken
        ? room.participants.find((candidate) => candidate.role === 'guest' && candidate.participantTokenHash && matchesDigest(participantToken, candidate.participantTokenHash))
        : undefined;

    if (participant && participant.role !== authorizedRole) throw new ApiError('This lobby session is no longer valid.', 403);
    const now = new Date().toISOString();
    const sessionToken = authorizedRole === 'guest' ? participantToken || randomBytes(24).toString('base64url') : '';
    if (!participant) {
      const occupyingGuests = room.participants.filter((candidate) => candidate.role === 'guest'
        && candidate.admission !== 'rejected'
        && (candidate.admission === 'pending' || Date.now() - Date.parse(candidate.lastSeenAt) < 30_000)).length;
      if (authorizedRole === 'guest' && occupyingGuests >= room.maxParticipants - 1) throw new ApiError('This screening is full. Ask the host for another seat.', 409);
      participant = {
        id: authorizedRole === 'host' ? room.hostParticipantId : randomUUID(),
        displayName,
        role: authorizedRole,
        cameraEnabled,
        microphoneEnabled,
        ready,
        lastSeenAt: now,
        admission: authorizedRole === 'guest' && room.requiresApproval ? 'pending' : 'admitted',
        requestedAt: authorizedRole === 'guest' && room.requiresApproval ? now : undefined,
      };
      if (authorizedRole === 'guest') {
        participant.participantTokenHash = digest(sessionToken);
        room.participants.push(participant);
        return {
          room: publicRoom(room), viewerRole: authorizedRole, participant: participantView(participant), participantToken: sessionToken,
          participantAdmission: participant.admission, participants: visibleParticipants(room), pendingRequests: [],
        };
      }
      room.participants.push(participant);
    }

    if (!participant) throw new ApiError('Your lobby session could not be created.');

    participant.displayName = displayName;
    participant.cameraEnabled = cameraEnabled;
    participant.microphoneEnabled = microphoneEnabled;
    participant.ready = ready;
    participant.lastSeenAt = now;
    return {
      room: publicRoom(room), viewerRole: authorizedRole, participant: participantView(participant),
      participantToken: authorizedRole === 'guest' ? sessionToken : undefined,
      participantAdmission: participant.role === 'guest' ? participant.admission || 'admitted' : undefined,
      participants: visibleParticipants(room), pendingRequests: authorizedRole === 'host' ? pendingRequests(room) : [],
    };
  });
}

function waitingSnapshot(room: RoomRecord, participant: LobbyParticipantRecord) {
  const host = room.participants.find(candidate => candidate.role === 'host');
  return {
    room: publicRoom(room),
    participant: {
      id: participant.id,
      displayName: participant.displayName,
      admission: participant.admission || 'admitted',
    },
    host: host ? { displayName: host.displayName } : null,
    participantCount: visibleParticipants(room).length,
    serverTime: new Date().toISOString(),
  };
}

async function updateWaitingRoom(roomId: string, payload: unknown) {
  if (!payload || typeof payload !== 'object') throw new ApiError('The waiting room update could not be read.');
  const values = payload as Record<string, unknown>;
  const action = values.action;
  return changeRoom(roomId, room => {
    const viewerRole = getRoomAccess(room, values.role, values.credential);
    if (viewerRole !== 'guest') throw new ApiError('Only an invited guest can use this waiting room.', 403);
    const token = typeof values.participantToken === 'string' ? values.participantToken : '';
    const participant = token ? room.participants.find(candidate => candidate.role === 'guest' && candidate.participantTokenHash && matchesDigest(token, candidate.participantTokenHash)) : undefined;
    if (!participant) throw new ApiError('Your guest session could not be found. Return to the lobby and request access again.', 403);
    const now = new Date().toISOString();

    if (action === 'heartbeat') {
      participant.lastSeenAt = now;
      return waitingSnapshot(room, participant);
    }
    if (action === 'retry') {
      if (isRoomClosed(room)) throw new ApiError('This screening room has ended.', 410);
      if (participant.admission !== 'rejected') throw new ApiError('There is no declined request to send again.', 409);
      participant.admission = 'pending';
      participant.requestedAt = now;
      participant.lastSeenAt = now;
      return waitingSnapshot(room, participant);
    }
    throw new ApiError('That waiting room action is not supported.');
  });
}

async function updateAdmission(roomId: string, payload: unknown) {
  if (!payload || typeof payload !== 'object') throw new ApiError('The admission request could not be read.');
  const values = payload as Record<string, unknown>;
  if (values.action !== 'admit' && values.action !== 'reject') throw new ApiError('Choose whether to admit or decline this guest.');
  if (typeof values.participantId !== 'string' || !values.participantId) throw new ApiError('Choose a guest from the waiting list.');
  return changeRoom(roomId, room => {
    if (getRoomAccess(room, values.role, values.credential) !== 'host') throw new ApiError('Only the host can manage guest requests.', 403);
    if (isRoomClosed(room)) throw new ApiError('This screening room has ended.', 410);
    const guest = room.participants.find(candidate => candidate.id === values.participantId && candidate.role === 'guest');
    if (!guest) throw new ApiError('This guest request is no longer available.', 404);
    if (guest.admission !== 'pending') throw new ApiError('This guest request has already been handled.', 409);
    guest.admission = values.action === 'admit' ? 'admitted' : 'rejected';
    if (values.action === 'admit') guest.lastSeenAt = new Date().toISOString();
    return { room: publicRoom(room), participants: visibleParticipants(room), pendingRequests: pendingRequests(room) };
  });
}

function endedSnapshot(room: RoomRecord, viewerRole: 'host' | 'guest') {
  const host = room.participants.find(candidate => candidate.role === 'host');
  const reopened = Boolean(room.reopenedAt && !isRoomClosed(room) && (room.status === 'lobby' || room.status === 'active'));
  const occupiedGuests = room.participants.filter(participant => participant.role === 'guest'
    && participant.admission !== 'rejected'
    && (participant.admission === 'pending' || Date.now() - Date.parse(participant.lastSeenAt) < 30_000)).length;
  return {
    room: publicRoom(room),
    viewerRole,
    hostName: host?.displayName || null,
    canRejoin: reopened && (viewerRole === 'host' || occupiedGuests < room.maxParticipants - 1),
    serverTime: new Date().toISOString(),
  };
}

async function reopenRoom(roomId: string, payload: unknown) {
  if (!payload || typeof payload !== 'object') throw new ApiError('The room could not be reopened.');
  const values = payload as Record<string, unknown>;
  return changeRoom(roomId, room => {
    if (getRoomAccess(room, values.role, values.credential) !== 'host') throw new ApiError('Only the host can reopen this room.', 403);
    if (!isRoomClosed(room)) throw new ApiError('This room is already open.', 409);
    const now = new Date();
    const nowIso = now.toISOString();
    room.status = 'lobby';
    room.endedAt = undefined;
    room.endReason = undefined;
    room.reopenedAt = nowIso;
    room.expiresAt = new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString();
    room.participants = room.participants.filter(participant => participant.role === 'host');
    const host = room.participants[0];
    if (host) { host.lastSeenAt = nowIso; host.ready = false; }
    room.playback = { sourceId: null, status: 'paused', position: 0, updatedAt: nowIso, revision: (room.playback?.revision || 0) + 1 };
    room.messages = [];
    room.reactions = [];
    return { room: publicRoom(room) };
  });
}

async function validateRoomRejoin(roomId: string, payload: unknown) {
  if (!payload || typeof payload !== 'object') throw new ApiError('The room access could not be checked.');
  const values = payload as Record<string, unknown>;
  return changeRoom(roomId, room => {
    const viewerRole = getRoomAccess(room, values.role, values.credential);
    if (!viewerRole) throw new ApiError('This room access is invalid. Reopen the invitation shared by the host.', 403);
    if (!room.reopenedAt || isRoomClosed(room) || (room.status !== 'lobby' && room.status !== 'active')) throw new ApiError('This room is not open for rejoining.', 409);
    if (viewerRole === 'guest') {
      const occupyingGuests = room.participants.filter(participant => participant.role === 'guest'
        && participant.admission !== 'rejected'
        && (participant.admission === 'pending' || Date.now() - Date.parse(participant.lastSeenAt) < 30_000)).length;
      if (occupyingGuests >= room.maxParticipants - 1) throw new ApiError('This screening is full. Ask the host for another seat.', 409);
    }
    return { room: publicRoom(room) };
  });
}

function readJson(request: RequestLike) {
  if (request.body !== undefined) {
    if (typeof request.body === 'string') {
      try {
        return Promise.resolve(JSON.parse(request.body) as unknown);
      } catch {
        return Promise.reject(new Error('The request body must be valid JSON.'));
      }
    }
    if (request.body instanceof Uint8Array) {
      try {
        return Promise.resolve(JSON.parse(new TextDecoder().decode(request.body)) as unknown);
      } catch {
        return Promise.reject(new Error('The request body must be valid JSON.'));
      }
    }
    return Promise.resolve(request.body);
  }
  return new Promise<unknown>((resolveBody, reject) => {
    const chunks: Uint8Array[] = [];
    request.on('data', chunk => chunks.push(chunk));
    request.once('error', reject);
    request.once('end', () => {
      const byteLength = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
      const bytes = new Uint8Array(byteLength);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      try {
        resolveBody(JSON.parse(new TextDecoder().decode(bytes)) as unknown);
      } catch {
        reject(new Error('The request body must be valid JSON.'));
      }
    });
  });
}

function safeOrigin(request: RequestLike) {
  const originHeader = request.headers.origin;
  if (typeof originHeader === 'string') {
    try {
      const origin = new URL(originHeader);
      if (origin.protocol === 'http:' || origin.protocol === 'https:') return origin.origin;
    } catch {
      // Fall through to the local development host.
    }
  }
  const hostHeader = request.headers.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  const forwardedProtocolHeader = request.headers['x-forwarded-proto'];
  const forwardedProtocol = (Array.isArray(forwardedProtocolHeader) ? forwardedProtocolHeader[0] : forwardedProtocolHeader)?.split(',')[0].trim();
  const protocol = forwardedProtocol === 'https' || forwardedProtocol === 'http'
    ? forwardedProtocol
    : roomApiEnvironment.VERCEL
      ? 'https'
      : 'http';
  return `${protocol}://${host || 'localhost:5173'}`;
}

async function createRoom(payload: unknown, origin: string) {
  if (!payload || typeof payload !== 'object') throw new Error('Enter a room name and choose a supported capacity.');
  const values = payload as Record<string, unknown>;
  const name = typeof values.roomName === 'string' ? values.roomName.trim() : '';
  if (!name || name.length > 40 || /[\u0000-\u001f]/.test(name)) throw new Error('Enter a room name between 1 and 40 characters.');
  if (values.privacy !== 'private') throw new Error('Only private rooms are available right now.');
  if (typeof values.maxParticipants !== 'number' || !capacities.has(values.maxParticipants)) throw new Error('Choose a room capacity from 2 to 10 people.');
  if (typeof values.allowCodeJoin !== 'boolean') throw new Error('Choose whether guests can join with a room code.');
  if (values.requiresApproval !== undefined && typeof values.requiresApproval !== 'boolean') throw new Error('Choose whether guests need host approval.');
  const maxParticipants = values.maxParticipants;
  const allowCodeJoin = values.allowCodeJoin;
  const requiresApproval = values.requiresApproval === true;

  let created!: { room: RoomRecord; inviteToken: string; hostToken: string };
  const storageMode = roomStorageMode();
  const persist = async () => {
    const rooms = storageMode === 'local' ? await readRooms() : [];
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const roomCode = makeRoomCode();
      if (rooms.some(room => room.roomCode === roomCode)) continue;
      const inviteToken = randomBytes(24).toString('base64url');
      const hostToken = randomBytes(24).toString('base64url');
      const now = new Date().toISOString();
      const room: RoomRecord = {
        id: randomUUID(),
        roomCode,
        name,
        privacy: 'private',
        maxParticipants,
        allowCodeJoin,
        requiresApproval,
        expiresAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        inviteTokenHash: digest(inviteToken),
        hostTokenHash: digest(hostToken),
        hostParticipantId: randomUUID(),
        participants: [],
        status: 'lobby',
        createdAt: now,
        playback: { sourceId: null, status: 'paused', position: 0, updatedAt: now, revision: 0 },
        messages: [],
        reactions: [],
      };
      try {
        if (storageMode === 'supabase') await createSupabaseRoom(room);
        else await saveRooms([...rooms, room]);
        created = { room, inviteToken, hostToken };
        return;
      } catch (cause) {
        if (storageMode !== 'supabase' || !(cause instanceof SupabaseStorageError) || cause.status !== 409) throw cause;
      }
    }
    throw new ApiError('We couldn’t reserve a room code. Please try again.', 503);
  };
  if (storageMode === 'local') {
    const operation = pendingWrite.then(persist);
    pendingWrite = operation.then(() => undefined, () => undefined);
    await operation;
  } else {
    await persist();
  }

  const invitation = new URL(`/room/${created.room.id}/lobby?invite=${encodeURIComponent(created.inviteToken)}`, origin);
  const invitationUrl = invitation.toString();
  const hostUrl = new URL(`/room/${created.room.id}/lobby?host=${encodeURIComponent(created.hostToken)}`, origin);
  return {
    room: {
      id: created.room.id,
      roomCode: created.room.roomCode,
      name: created.room.name,
      privacy: created.room.privacy,
      maxParticipants: created.room.maxParticipants,
      allowCodeJoin: created.room.allowCodeJoin,
      requiresApproval: created.room.requiresApproval === true,
      status: created.room.status,
      expiresAt: created.room.expiresAt,
      createdAt: created.room.createdAt,
    },
    invitationUrl,
    roomPath: hostUrl.pathname + hostUrl.search,
  };
}

const middleware: Middleware = (request, response, next) => {
  const url = new URL(request.url || '/', 'http://localhost');
  if (url.pathname === '/api/rooms' && request.method === 'POST') {
    void readJson(request)
      .then(payload => createRoom(payload, safeOrigin(request)))
      .then(room => respond(response, 201, room))
      .catch(error => respond(response, error instanceof ApiError ? error.status : 400, { message: error instanceof Error ? error.message : 'The room could not be created.' }));
    return;
  }

  const endedMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/ended$/i);
  if (endedMatch && request.method === 'GET') {
    const [, roomId] = endedMatch;
    const role = url.searchParams.has('host') ? 'host' : url.searchParams.has('invite') ? 'invite' : 'code';
    const credential = url.searchParams.get(role) || '';
    void readRoomById(roomId).then(room => {
      if (!room) throw new ApiError('This room is no longer available.', 404);
      const viewerRole = getRoomAccess(room, role, credential);
      if (!viewerRole) throw new ApiError('This room access is invalid. Reopen the invitation shared by the host.', 403);
      respond(response, 200, endedSnapshot(room, viewerRole));
    }).catch(error => respond(response, error instanceof ApiError ? error.status : 500, { message: error instanceof Error ? error.message : 'The room status could not be loaded.' }));
    return;
  }

  const reopenMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/reopen$/i);
  if (reopenMatch && request.method === 'POST') {
    const [, roomId] = reopenMatch;
    void readJson(request).then(payload => reopenRoom(roomId, payload))
      .then(result => respond(response, 200, result))
      .catch(error => respond(response, error instanceof ApiError ? error.status : 400, { message: error instanceof Error ? error.message : 'The room could not be reopened.' }));
    return;
  }

  const rejoinMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/rejoin$/i);
  if (rejoinMatch && request.method === 'POST') {
    const [, roomId] = rejoinMatch;
    void readJson(request).then(payload => validateRoomRejoin(roomId, payload))
      .then(result => respond(response, 200, result))
      .catch(error => respond(response, error instanceof ApiError ? error.status : 400, { message: error instanceof Error ? error.message : 'This room could not be reopened.' }));
    return;
  }

  const waitingMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/waiting$/i);
  if (waitingMatch && request.method === 'GET') {
    const [, roomId] = waitingMatch;
    const role = url.searchParams.has('host') ? 'host' : url.searchParams.has('invite') ? 'invite' : 'code';
    const credential = url.searchParams.get(role) || '';
    const token = url.searchParams.get('participantToken') || '';
    void readRoomById(roomId).then(room => {
      if (!room) throw new ApiError('This room is no longer available.', 404);
      if (getRoomAccess(room, role, credential) !== 'guest') throw new ApiError('Only an invited guest can use this waiting room.', 403);
      const participant = room.participants.find(candidate => candidate.role === 'guest' && candidate.participantTokenHash && matchesDigest(token, candidate.participantTokenHash));
      if (!participant) throw new ApiError('Your guest session could not be found. Return to the lobby and request access again.', 403);
      respond(response, 200, waitingSnapshot(room, participant));
    }).catch(error => respond(response, error instanceof ApiError ? error.status : 500, { message: error instanceof Error ? error.message : 'The waiting room could not be loaded.' }));
    return;
  }
  if (waitingMatch && request.method === 'POST') {
    const [, roomId] = waitingMatch;
    void readJson(request).then(payload => updateWaitingRoom(roomId, payload))
      .then(result => respond(response, 200, result))
      .catch(error => respond(response, error instanceof ApiError ? error.status : 400, { message: error instanceof Error ? error.message : 'The waiting room could not be updated.' }));
    return;
  }

  const admissionsMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/admissions$/i);
  if (admissionsMatch && request.method === 'POST') {
    const [, roomId] = admissionsMatch;
    void readJson(request).then(payload => updateAdmission(roomId, payload))
      .then(result => respond(response, 200, result))
      .catch(error => respond(response, error instanceof ApiError ? error.status : 400, { message: error instanceof Error ? error.message : 'The guest request could not be updated.' }));
    return;
  }

  const lobbyMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/lobby$/i);
  if (lobbyMatch && request.method === 'GET') {
    const [, roomId] = lobbyMatch;
    void readRoomById(roomId).then((room) => {
      if (!room) {
        respond(response, 404, { message: 'This screening room is no longer available.' });
        return;
      }
      const accessType = url.searchParams.has('host') ? 'host' : url.searchParams.has('invite') ? 'invite' : 'code';
      const credential = url.searchParams.get(accessType) || '';
      const viewerRole = getRoomAccess(room, accessType, credential);
      if (!viewerRole) {
        respond(response, 403, { message: 'This room access is invalid. Reopen the link shared by the host.' });
        return;
      }
      const participantToken = url.searchParams.get('participantToken') || '';
      const ownParticipant = viewerRole === 'guest' && participantToken
        ? room.participants.find(candidate => candidate.role === 'guest' && candidate.participantTokenHash && matchesDigest(participantToken, candidate.participantTokenHash))
        : undefined;
      respond(response, 200, {
        room: publicRoom(room),
        viewerRole,
        participants: visibleParticipants(room),
        participantAdmission: ownParticipant?.admission || undefined,
        pendingRequests: viewerRole === 'host' ? pendingRequests(room) : [],
      });
    }).catch(() => respond(response, 500, { message: 'The screening lobby could not be loaded.' }));
    return;
  }

  if (lobbyMatch && request.method === 'POST') {
    const [, roomId] = lobbyMatch;
    void readJson(request)
      .then((payload) => updateLobbyParticipant(roomId, payload))
      .then((lobby) => respond(response, 200, lobby))
      .catch((error) => respond(response, error instanceof ApiError ? error.status : 400, { message: error instanceof Error ? error.message : 'Your lobby settings could not be saved.' }));
    return;
  }

  const liveKitMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/livekit-token$/i);
  if (liveKitMatch && request.method === 'POST') {
    const [, roomId] = liveKitMatch;
    void readJson(request)
      .then(payload => createLiveKitToken(roomId, payload))
      .then(token => respond(response, 200, token))
      .catch(error => respond(response, error instanceof ApiError ? error.status : 500, { message: error instanceof Error ? error.message : 'The call could not be connected.' }));
    return;
  }

  const theaterMatch = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)\/theater$/i);
  if (theaterMatch && request.method === 'GET') {
    const [, roomId] = theaterMatch;
    const role = url.searchParams.has('host') ? 'host' : url.searchParams.has('invite') ? 'invite' : 'code';
    const credential = url.searchParams.get(role) || '';
    const participantToken = url.searchParams.get('participantToken') || '';
    void readRoomById(roomId).then(room => {
      if (!room) throw new ApiError('This screening room is no longer available.', 404);
      const { viewerRole, participant } = authorizedTheaterParticipant(room, role, credential, participantToken);
      respond(response, 200, theaterSnapshot(room, viewerRole, participant));
    }).catch(error => respond(response, error instanceof ApiError ? error.status : 500, { message: error instanceof Error ? error.message : 'The screening could not be loaded.' }));
    return;
  }
  if (theaterMatch && request.method === 'POST') {
    const [, roomId] = theaterMatch;
    void readJson(request)
      .then(payload => changeTheater(roomId, payload))
      .then(snapshot => respond(response, 200, snapshot))
      .catch(error => respond(response, error instanceof ApiError ? error.status : 400, { message: error instanceof Error ? error.message : 'The screening action could not be completed.' }));
    return;
  }

  const roomId = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]+)$/i)?.[1];
  if (roomId && request.method === 'GET') {
    const invite = url.searchParams.get('invite') || '';
    void readRoomById(roomId).then(room => {
      if (!room || !invite || !matchesDigest(invite, room.inviteTokenHash)) {
        respond(response, 404, { message: 'This invitation is invalid or the room is no longer available.' });
        return;
      }
      respond(response, 200, {
        room: {
          id: room.id,
          roomCode: room.roomCode,
          name: room.name,
          privacy: room.privacy,
          maxParticipants: room.maxParticipants,
          allowCodeJoin: room.allowCodeJoin,
          requiresApproval: room.requiresApproval === true,
          status: room.status,
          expiresAt: room.expiresAt,
          endedAt: room.endedAt,
          endReason: room.endReason,
          reopenedAt: room.reopenedAt,
          createdAt: room.createdAt,
        },
      });
    }).catch(() => respond(response, 500, { message: 'Room details could not be loaded.' }));
    return;
  }

  const roomCode = url.pathname.match(/^\/api\/rooms\/code\/([a-z0-9-]+)$/i)?.[1];
  if (roomCode && request.method === 'GET') {
    const normalizedCode = roomCode.replace(/-/g, '').toUpperCase();
    void readRoomByCode(normalizedCode).then(room => {
      if (room && !room.allowCodeJoin) {
        respond(response, 404, { message: 'That code is invalid, or this room only accepts invitation links.' });
        return;
      }
      if (!room) {
        respond(response, 404, { message: 'That code is invalid, or this room only accepts invitation links.' });
        return;
      }
      respond(response, 200, {
        room: {
          id: room.id,
          roomCode: room.roomCode,
          name: room.name,
          privacy: room.privacy,
          maxParticipants: room.maxParticipants,
          allowCodeJoin: room.allowCodeJoin,
          requiresApproval: room.requiresApproval === true,
          status: room.status,
          expiresAt: room.expiresAt,
          createdAt: room.createdAt,
        },
      });
    }).catch(() => respond(response, 500, { message: 'Room lookup could not be completed.' }));
    return;
  }

  next();
};

export function setRoomApiEnvironment(environment: Record<string, string | undefined>) {
  roomApiEnvironment = environment;
}

export async function handleRoomApiWebRequest(request: Request): Promise<Response> {
  const requestUrl = new URL(request.url);
  const routedResource = requestUrl.searchParams.get('f2resource');
  const routedAction = requestUrl.searchParams.get('f2action');
  if (routedResource && routedAction) {
    requestUrl.pathname = `/api/rooms/${encodeURIComponent(routedResource)}/${encodeURIComponent(routedAction)}`;
    requestUrl.searchParams.delete('f2resource');
    requestUrl.searchParams.delete('f2action');
  }

  let body: unknown = null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const text = await request.text();
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        return Response.json({ message: 'The request body must be valid JSON.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
      }
    }
  }

  const headers: RequestLike['headers'] = {};
  request.headers.forEach((value, key) => { headers[key] = value; });
  headers.host ||= requestUrl.host;
  const requestLike: RequestLike = {
    method: request.method,
    url: requestUrl.toString(),
    body,
    headers,
    on() { return this; },
    once() { return this; },
  };

  return new Promise((resolveResponse) => {
    let complete = false;
    let statusCode = 200;
    const responseHeaders = new Headers();
    const completeResponse = (content = '') => {
      if (complete) return;
      complete = true;
      resolveResponse(new Response(content, { status: statusCode, headers: responseHeaders }));
    };
    const responseLike: ResponseLike = {
      get statusCode() { return statusCode; },
      set statusCode(value: number) { statusCode = value; },
      setHeader(name, value) { responseHeaders.set(name, value); },
      end(content) { completeResponse(content); },
    };

    try {
      middleware(requestLike, responseLike, () => respond(responseLike, 404, { message: 'This room API route does not exist.' }));
    } catch (error) {
      respond(responseLike, 500, { message: error instanceof Error ? error.message : 'The room API request could not be completed.' });
    }
  });
}

export function roomApi(environment: Record<string, string | undefined> = {}): Plugin {
  setRoomApiEnvironment(environment);
  return {
    name: 'flick2gether-room-api',
    configureServer(server) {
      server.middlewares.use(middleware as never);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware as never);
    },
  };
}
