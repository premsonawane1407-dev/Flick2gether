import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '../components/Icon';
import { useLobbyMedia } from '../hooks/useLobbyMedia';
import { getDefaultDisplayName } from '../services/preferences';
import { getLobby, updateAdmission, updateLobbyParticipant, updateTheater, type AdmissionRequest, type LobbyAccess, type LobbyParticipant, type LobbyState } from '../services/rooms';

type LobbySnapshot = Omit<LobbyState, 'participant' | 'participantToken'>;

function readAccess(): LobbyAccess | null {
  const query = new URLSearchParams(window.location.search);
  if (query.get('host')) return { type: 'host', credential: query.get('host')! };
  if (query.get('invite')) return { type: 'invite', credential: query.get('invite')! };
  if (query.get('code')) return { type: 'code', credential: query.get('code')! };
  return null;
}

function initials(name: string) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');
  return letters.toUpperCase() || 'F2';
}

function participantTokenKey(roomId: string) { return `flick2gether-lobby-token:${roomId}`; }
function participantIdKey(roomId: string) { return `flick2gether-lobby-participant:${roomId}`; }
function participantNameKey(roomId: string) { return `flick2gether-lobby-name:${roomId}`; }
function participantReadyKey(roomId: string) { return `flick2gether-lobby-ready:${roomId}`; }

function safeSessionRead(key: string) {
  try { return window.localStorage.getItem(key) || window.sessionStorage.getItem(key) || ''; } catch { return ''; }
}

function safeSessionWrite(key: string, value: string) {
  try { window.localStorage.setItem(key, value); window.sessionStorage.setItem(key, value); } catch { /* Session recovery is optional. */ }
}

function makeParticipantToken() {
  const bytes = window.crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function PreRoomLobbyPage({ roomId, onHome, onEnterRoom }: { roomId: string; onHome: () => void; onEnterRoom: (path: string) => void }) {
  const [access] = useState(readAccess);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [ready, setReady] = useState(false);
  const [displayName, setDisplayName] = useState(() => safeSessionRead(participantNameKey(roomId)) || getDefaultDisplayName());
  const [participantId, setParticipantId] = useState(() => safeSessionRead(participantIdKey(roomId)));
  const [participantToken, setParticipantToken] = useState(() => safeSessionRead(participantTokenKey(roomId)));
  const [inviteUrl] = useState(() => safeSessionRead(`flick2gether-invite:${roomId}`));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [admissionBusy, setAdmissionBusy] = useState('');
  const readyRef = useRef(false);
  const enteredRoomRef = useRef(false);
  const nameRef = useRef(displayName);
  const media = useLobbyMedia();

  useEffect(() => { readyRef.current = ready; }, [ready]);
  useEffect(() => { nameRef.current = displayName; }, [displayName]);

  useEffect(() => {
    if (!lobby || !joined || !access || enteredRoomRef.current) return;
    const query = `${access.type}=${encodeURIComponent(access.credential)}`;
    if (lobby.room.status === 'ended' || lobby.room.status === 'expired') {
      enteredRoomRef.current = true;
      onEnterRoom(`/room/${encodeURIComponent(roomId)}/ended?${query}`);
      return;
    }
    if (lobby.viewerRole === 'guest' && (lobby.participantAdmission === 'pending' || lobby.participantAdmission === 'rejected' || lobby.room.status === 'lobby')) {
      enteredRoomRef.current = true;
      onEnterRoom(`/room/${encodeURIComponent(roomId)}/waiting?${query}`);
      return;
    }
    if (lobby.room.status !== 'active') return;
    enteredRoomRef.current = true;
    onEnterRoom(`/room/${encodeURIComponent(roomId)}?${query}`);
  }, [access, joined, lobby, onEnterRoom, roomId]);

  const acceptLobby = useCallback((next: LobbySnapshot) => {
    setLobby(next);
    setError('');
  }, []);

  const refreshLobby = useCallback(async (signal?: AbortSignal) => {
    if (!access) return;
    const result = await getLobby(roomId, access, signal, participantToken || undefined);
    acceptLobby(result);
  }, [access, acceptLobby, roomId]);

  const saveParticipant = useCallback(async (nextReady: boolean, name = nameRef.current) => {
    if (!access) throw new Error('This invitation is missing its private room access. Ask the host to share it again.');
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 32) throw new Error('Enter a display name between 1 and 32 characters.');
    const guestToken = access.type === 'host' ? '' : participantToken || safeSessionRead(participantTokenKey(roomId)) || makeParticipantToken();
    if (guestToken) {
      setParticipantToken(guestToken);
      safeSessionWrite(participantTokenKey(roomId), guestToken);
    }
    const result = await updateLobbyParticipant({
      roomId,
      access,
      participantToken: guestToken || participantToken || undefined,
      displayName: cleanName,
      cameraEnabled: media.cameraEnabled,
      microphoneEnabled: media.microphoneEnabled,
      ready: nextReady,
    });
    if (result.participantToken) {
      setParticipantToken(result.participantToken);
      safeSessionWrite(participantTokenKey(roomId), result.participantToken);
    }
    setParticipantId(result.participant.id);
    safeSessionWrite(participantIdKey(roomId), result.participant.id);
    safeSessionWrite(participantNameKey(roomId), cleanName);
    safeSessionWrite(participantReadyKey(roomId), String(nextReady));
    setDisplayName(cleanName);
    setReady(nextReady);
    setJoined(true);
    setLobby({ room: result.room, viewerRole: result.viewerRole, participants: result.participants, participantAdmission: result.participantAdmission, pendingRequests: result.pendingRequests });
    return result;
  }, [access, media.cameraEnabled, media.microphoneEnabled, participantToken, roomId]);

  useEffect(() => {
    const controller = new AbortController();
    if (!access) {
      setError('This room link is missing its access code. Ask the host for a fresh invitation.');
      setLoading(false);
      return () => controller.abort();
    }
    void getLobby(roomId, access, controller.signal, participantToken || undefined)
      .then(async result => {
        acceptLobby(result);
        setLoading(false);
        const storedId = safeSessionRead(participantIdKey(roomId));
        const storedToken = safeSessionRead(participantTokenKey(roomId));
        if (!storedId) return;
        const rememberedName = safeSessionRead(participantNameKey(roomId)) || result.participants.find(item => item.id === storedId)?.displayName || '';
        if (!rememberedName) return;
        setParticipantId(storedId);
        setParticipantToken(storedToken);
        setDisplayName(rememberedName);
        const rememberedReady = safeSessionRead(participantReadyKey(roomId)) === 'true';
        try {
          const resumed = await updateLobbyParticipant({
            roomId,
            access,
            participantToken: storedToken || undefined,
            displayName: rememberedName,
            cameraEnabled: false,
            microphoneEnabled: false,
            ready: rememberedReady,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (resumed.participantToken) {
            setParticipantToken(resumed.participantToken);
            safeSessionWrite(participantTokenKey(roomId), resumed.participantToken);
          }
          setParticipantId(resumed.participant.id);
          safeSessionWrite(participantIdKey(roomId), resumed.participant.id);
          safeSessionWrite(participantNameKey(roomId), rememberedName);
          safeSessionWrite(participantReadyKey(roomId), String(rememberedReady));
          setReady(rememberedReady);
          setJoined(true);
          setLobby({ room: resumed.room, viewerRole: resumed.viewerRole, participants: resumed.participants, participantAdmission: resumed.participantAdmission, pendingRequests: resumed.pendingRequests });
        } catch (resumeError) {
          if (controller.signal.aborted) return;
          if (resumeError instanceof Error && /session expired|invalid/i.test(resumeError.message)) {
            try {
              window.localStorage.removeItem(participantTokenKey(roomId));
              window.localStorage.removeItem(participantIdKey(roomId));
              window.sessionStorage.removeItem(participantTokenKey(roomId));
              window.sessionStorage.removeItem(participantIdKey(roomId));
            } catch { /* The lobby remains usable without storage. */ }
            setParticipantToken('');
            setParticipantId('');
          } else setError(resumeError instanceof Error ? resumeError.message : 'Your lobby session could not be restored.');
        }
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'This screening lobby could not be loaded.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [access, acceptLobby, participantToken, roomId]);

  useEffect(() => {
    if (!lobby || !access) return undefined;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      void refreshLobby(controller.signal).catch(cause => {
        if (!controller.signal.aborted) setNotice(cause instanceof Error ? 'Connection interrupted. Reconnecting…' : 'Reconnecting to the lobby…');
      });
    }, 3500);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [access, lobby?.room.id, refreshLobby]);

  useEffect(() => {
    if (!joined || !access) return undefined;
    const timer = window.setInterval(() => {
      void updateLobbyParticipant({
        roomId,
        access,
        participantToken: participantToken || undefined,
        displayName: nameRef.current,
        cameraEnabled: media.cameraEnabled,
        microphoneEnabled: media.microphoneEnabled,
        ready: readyRef.current,
      }).then(result => {
        setNotice('');
        setLobby({ room: result.room, viewerRole: result.viewerRole, participants: result.participants, participantAdmission: result.participantAdmission, pendingRequests: result.pendingRequests });
      }).catch(() => setNotice('Connection interrupted. Reconnecting…'));
    }, 9000);
    return () => window.clearInterval(timer);
  }, [access, joined, media.cameraEnabled, media.microphoneEnabled, participantToken, roomId]);

  async function handleReady() {
    if (joining) return;
    setJoining(true);
    setError('');
    try {
      const result = await saveParticipant(true);
      const isHost = result.viewerRole === 'host';
      setNotice(isHost ? 'You’re in. Your guests will appear here as they arrive.' : 'You’re in. The host will see that you’re ready.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your lobby settings could not be saved. Try again.');
    } finally {
      setJoining(false);
    }
  }

  async function editSetup() {
    setJoining(true);
    setError('');
    try {
      await saveParticipant(false);
      setNotice('Your setup is saved. You can mark yourself ready again when you’re set.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your lobby settings could not be saved.');
    } finally {
      setJoining(false);
    }
  }

  async function startScreening() {
    if (!access || access.type !== 'host' || !participantId || launching) return;
    setLaunching(true);
    setError('');
    try {
      const result = await updateTheater({ roomId, access, participantToken: '', action: { type: 'start' } });
      setLobby({ room: result.room, viewerRole: result.viewerRole, participants: result.participants });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The screening could not be started. Try again.');
      setLaunching(false);
    }
  }

  async function handleAdmission(request: AdmissionRequest, action: 'admit' | 'reject') {
    if (!access || access.type !== 'host' || admissionBusy) return;
    setAdmissionBusy(request.participantId);
    setError('');
    try {
      const result = await updateAdmission({ roomId, credential: access.credential, participantId: request.participantId, action });
      setLobby(current => current ? { ...current, room: result.room, participants: result.participants, pendingRequests: result.pendingRequests } : current);
      setNotice(action === 'admit' ? `${request.displayName} is in. They’ll see the room update shortly.` : `${request.displayName} can’t join this screening.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That guest request could not be updated.');
    } finally {
      setAdmissionBusy('');
    }
  }

  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access is unavailable. You can select and copy the invitation text.');
    }
  }

  async function shareInvite() {
    if (!inviteUrl) return;
    if (navigator.share) {
      try { await navigator.share({ title: lobby?.room.name || 'Flick2gether screening', text: 'Join my Flick2gether screening.', url: inviteUrl }); }
      catch (cause) { if (cause instanceof Error && cause.name !== 'AbortError') setError('Sharing isn’t available here. Copy the invitation link instead.'); }
      return;
    }
    await copyText(inviteUrl);
  }

  const isHost = lobby?.viewerRole === 'host';
  const participants = lobby?.participants || [];
  const hostParticipant = participants.find(participant => participant.role === 'host');
  const participantCount = participants.length;
  const everyoneReady = participantCount > 0 && participants.every(participant => participant.ready);
  const canSelectSpeaker = media.canSelectSpeaker;

  return (
    <section className="lobby-page" aria-labelledby="lobby-title">
      <div className="lobby-page__grain" aria-hidden="true" />
      <div className="lobby-page__inner">
        <div className="lobby-heading">
          <div>
            <p className="create-eyebrow"><span />BEFORE THE SCREENING</p>
            <h1 id="lobby-title">Make yourself<br /><em>at home.</em></h1>
            <p className="lobby-heading__copy">Get your setup ready while everyone gathers. The show will begin shortly.</p>
          </div>
          <div className="lobby-heading__room">
            <span className="create-label">YOUR SCREENING</span>
            <strong>{loading ? 'Opening your room…' : lobby?.room.name || 'Private screening'}</strong>
            <span className="lobby-status"><i />{lobby?.room.status === 'active' ? 'Screening started' : isHost ? 'Waiting for your guests' : hostParticipant ? 'Your host is here' : 'Waiting for the host'}</span>
          </div>
        </div>

        <div className="lobby-layout">
          <div className="lobby-main">
            <div className={media.cameraEnabled ? 'lobby-preview is-camera-on' : 'lobby-preview'} aria-label="Camera preview">
              <video ref={media.videoRef} autoPlay muted playsInline aria-label="Your live camera preview" />
              {!media.cameraEnabled && <div className="lobby-preview__placeholder"><div className="lobby-preview__halo" /><span className="lobby-preview__avatar">{initials(displayName)}</span><strong>{displayName.trim() || 'Your camera is off'}</strong><span>{media.cameraStatus === 'requesting' ? 'Opening your camera…' : 'You’ll appear here when your camera is on.'}</span></div>}
              <div className="lobby-preview__top"><span><i />LOCAL CAMERA PREVIEW</span><span>{media.cameraEnabled ? 'VISIBLE TO YOU' : 'CAMERA OFF'}</span></div>
              <div className="lobby-preview__bottom"><span>{displayName.trim() || 'YOUR PREVIEW'}</span><span>FLICK2GETHER / PRIVATE ROOM</span></div>
              <div className="lobby-preview__controls">
                <button type="button" className={media.cameraEnabled ? 'lobby-control is-on' : 'lobby-control'} onClick={() => media.cameraEnabled ? media.stopCamera() : void media.startCamera()} aria-label={media.cameraEnabled ? 'Turn camera off' : 'Turn camera on'} title={media.cameraEnabled ? 'Turn camera off' : 'Turn camera on'} disabled={media.cameraStatus === 'requesting'}><Icon name={media.cameraEnabled ? 'camera' : 'camera-off'} /></button>
                <button type="button" className={media.microphoneEnabled ? 'lobby-control is-on' : 'lobby-control'} onClick={() => void media.toggleMicrophone()} aria-label={media.microphoneEnabled ? 'Mute microphone' : 'Unmute microphone'} title={media.microphoneEnabled ? 'Mute microphone' : 'Unmute microphone'} disabled={media.microphoneStatus === 'requesting'}><Icon name={media.microphoneEnabled ? 'mic' : 'mic-off'} /></button>
                <button type="button" className={settingsOpen ? 'lobby-control is-on' : 'lobby-control'} onClick={() => setSettingsOpen(value => !value)} aria-expanded={settingsOpen} aria-controls="lobby-device-settings" aria-label="Open audio and video settings" title="Audio & video settings"><Icon name="settings" /></button>
              </div>
            </div>

            <div className="lobby-setup">
              <div className="lobby-setup__name">
                <label className="create-label" htmlFor="lobby-display-name">YOUR NAME</label>
                <input id="lobby-display-name" value={displayName} onChange={event => setDisplayName(event.target.value.slice(0, 32))} onBlur={() => setDisplayName(value => value.trim())} placeholder="How should everyone know you?" maxLength={32} autoComplete="nickname" aria-describedby="lobby-name-help" />
                <small id="lobby-name-help">This is how you’ll appear in the room.</small>
              </div>
              <div className="lobby-setup__mic">
                <div className="lobby-mic-status"><span className={media.microphoneEnabled ? 'lobby-mic-status__dot is-on' : 'lobby-mic-status__dot'} /><span>{media.microphoneEnabled ? media.inputLevel > .08 ? 'Your microphone is working.' : 'Say something to check your level.' : 'Enable your microphone to test it.'}</span></div>
                <div className="lobby-meter" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(media.inputLevel * 100)}>
                  {Array.from({ length: 24 }, (_, index) => <i key={index} style={{ '--meter-level': Math.max(.07, Math.min(1, media.inputLevel * (0.72 + ((index % 5) * .12)))) } as CSSProperties} />)}
                </div>
              </div>
            </div>
            <p className="lobby-local-note">Your camera preview and microphone test stay on this device. Live video chat isn’t connected yet.</p>

            {settingsOpen && <section className="lobby-device-settings" id="lobby-device-settings" aria-labelledby="lobby-settings-title">
              <div className="lobby-device-settings__heading"><span className="create-label" id="lobby-settings-title">AUDIO & VIDEO SETTINGS</span><button type="button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><Icon name="close" /></button></div>
              <div className="lobby-device-grid">
                <label><span>Camera</span><select value={media.cameraDeviceId} onChange={event => void media.startCamera(event.target.value)} disabled={!media.cameras.length}><option value="">Default camera</option>{media.cameras.map((device, index) => <option key={device.deviceId || `camera-${index}`} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}</select></label>
                <label><span>Microphone</span><select value={media.microphoneDeviceId} onChange={event => void media.startMicrophone(event.target.value)} disabled={!media.microphones.length}><option value="">Default microphone</option>{media.microphones.map((device, index) => <option key={device.deviceId || `microphone-${index}`} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select></label>
                <div className="lobby-device-settings__speaker"><span>Speaker output</span>{canSelectSpeaker ? <><div><strong>{media.speakerDevice?.label || 'System default'}</strong><button type="button" onClick={() => void media.chooseSpeaker()}>Choose</button></div>{media.speakerDevice && <button className="lobby-speaker-test" type="button" onClick={() => void media.testSpeaker()}>Test speaker <Icon name="volume" /></button>}</> : <p>Speaker selection isn’t supported in this browser. Your system default will be used.</p>}</div>
              </div>
              {media.cameraError && <p className="lobby-inline-error" role="status">{media.cameraError}</p>}
              {media.microphoneError && <p className="lobby-inline-error" role="status">{media.microphoneError}</p>}
              {media.speakerError && <p className="lobby-inline-error" role="status">{media.speakerError}</p>}
              {!media.cameraError && !media.microphoneError && !media.speakerError && <p className="lobby-device-settings__note">Camera and microphone access starts only when you switch them on. Device preferences stay in this tab.</p>}
            </section>}

            {!settingsOpen && (media.cameraError || media.microphoneError || media.speakerError) && <div className="lobby-media-errors" role="status">{[media.cameraError, media.microphoneError, media.speakerError].filter(Boolean).map(message => <p key={message}>{message}</p>)}</div>}

            <div className="lobby-entry">
              <div className="lobby-entry__copy"><span className="create-label">{isHost ? 'HOST CHECK-IN' : 'YOUR SEAT'}</span><strong>{joined ? ready ? 'You’re all set.' : 'You’re in the room.' : isHost ? 'Your screening room is ready.' : 'One more moment before the film.'}</strong><span>{joined ? ready ? isHost ? 'Your guests will appear as they arrive.' : 'Just waiting for the host to start the screening.' : 'Your name and setup are saved in the lobby.' : 'Let everyone know you’re ready to join.'}</span></div>
              {!joined ? <button className="ticket-button ticket-button--light lobby-entry__button" type="button" onClick={() => void handleReady()} disabled={joining || loading || !displayName.trim()}><span>{joining ? 'Joining the lobby…' : isHost ? 'Join as host' : 'I’m Ready'}</span>{joining ? <span className="create-spinner" aria-hidden="true" /> : <Icon name="arrow" />}</button>
                : ready ? <button className="lobby-entry__edit" type="button" onClick={() => void editSetup()} disabled={joining}>Edit my setup</button>
                  : <button className="ticket-button ticket-button--light lobby-entry__button" type="button" onClick={() => void handleReady()} disabled={joining || !displayName.trim()}><span>{joining ? 'Saving…' : 'I’m Ready'}</span>{joining ? <span className="create-spinner" aria-hidden="true" /> : <Icon name="arrow" />}</button>}
            </div>
          </div>

          <aside className="lobby-side" aria-label="Screening lobby details">
            {isHost && lobby?.room.requiresApproval && <section className="lobby-panel lobby-admissions" aria-labelledby="lobby-admissions-title">
              <header className="lobby-panel__header"><div><span className="create-label">AT THE DOOR</span><h2 id="lobby-admissions-title">Waiting for you <span>{(lobby.pendingRequests || []).length.toString().padStart(2, '0')}</span></h2></div><span className="lobby-presence"><i />LIVE</span></header>
              {(lobby.pendingRequests || []).length ? <ul className="lobby-admission-list">{lobby.pendingRequests!.map(request => <li key={request.participantId}>
                <span className="lobby-participant__avatar">{initials(request.displayName)}</span>
                <span className="lobby-admission-list__copy"><strong>{request.displayName}</strong><small>Asked at {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(request.requestedAt))}</small></span>
                <button className="lobby-admission-list__decline" type="button" onClick={() => void handleAdmission(request, 'reject')} disabled={Boolean(admissionBusy)} aria-label={`Decline ${request.displayName}`}>{admissionBusy === request.participantId ? '…' : 'Decline'}</button>
                <button className="lobby-admission-list__admit" type="button" onClick={() => void handleAdmission(request, 'admit')} disabled={Boolean(admissionBusy)}>{admissionBusy === request.participantId ? '…' : 'Let in'}</button>
              </li>)}</ul> : <div className="lobby-admission-empty"><span className="lobby-admission-empty__door" aria-hidden="true" /><strong>No one’s waiting at the door.</strong><p>New requests will appear here while you get the room ready.</p></div>}
            </section>}
            <section className="lobby-panel lobby-participants" aria-labelledby="lobby-participants-title">
              <header className="lobby-panel__header"><div><span className="create-label">THE GUEST LIST</span><h2 id="lobby-participants-title">In the lobby <span>{participantCount.toString().padStart(2, '0')}</span></h2></div><span className="lobby-presence"><i />LIVE</span></header>
              {participants.length ? <ul className="lobby-participant-list">{participants.map(participant => <ParticipantRow key={participant.id} participant={participant} current={participant.id === participantId} />)}</ul> : <div className="lobby-empty"><span className="lobby-empty__mark"><Icon name="users" /></span><strong>You’re the first one here.</strong><p>Your friends will appear here as they join.</p></div>}
              {isHost && lobby?.room.allowCodeJoin && <div className="lobby-share"><div><span className="create-label">ROOM CODE</span><strong>{lobby.room.roomCode}</strong></div><button type="button" onClick={() => void copyText(lobby.room.roomCode)} aria-label="Copy room code"><Icon name={copied ? 'check' : 'copy'} />{copied ? 'Copied' : 'Copy code'}</button></div>}
              {isHost && inviteUrl && <div className="lobby-share lobby-share--link"><div><span className="create-label">PRIVATE INVITATION</span><strong>Send your guests the room link.</strong></div><button type="button" onClick={() => void shareInvite()} aria-label="Share private invitation"><Icon name="share" />Share</button></div>}
            </section>

            <section className="lobby-panel lobby-room-info" aria-labelledby="lobby-room-info-title">
              <header className="lobby-panel__header"><div><span className="create-label">THE SCREENING</span><h2 id="lobby-room-info-title">Room details</h2></div><span className="lobby-room-info__seal">F<span>2</span></span></header>
              <dl>
                <div><dt>ROOM</dt><dd>{lobby?.room.name || 'Loading…'}</dd></div>
                <div><dt>HOST</dt><dd>{hostParticipant?.displayName || (isHost && joined ? displayName : 'Host hasn’t joined yet')}{isHost && <small>YOU</small>}</dd></div>
                <div><dt>CAPACITY</dt><dd>{participantCount} / {lobby?.room.maxParticipants || '—'} seats</dd></div>
                <div><dt>PRIVACY</dt><dd><Icon name="lock" />Private by invitation</dd></div>
                <div><dt>STATUS</dt><dd><i className="lobby-state-dot" />{lobby?.room.status === 'active' ? 'Screening started' : everyoneReady ? 'Everyone is ready' : 'Gathering everyone'}</dd></div>
              </dl>
            </section>

            {isHost && <section className="lobby-host-note" aria-labelledby="lobby-host-title"><span className="lobby-host-note__icon"><Icon name="screen" /></span><div><span className="create-label">HOST CONTROLS</span><h2 id="lobby-host-title">Screening launch</h2><p>Start the room when your guests are ready. Choose one of the project preview clips once the theater opens.</p><button type="button" onClick={() => void startScreening()} disabled={!joined || !ready || launching || lobby?.room.status === 'active'}>{launching ? 'Opening the theater…' : 'Start screening'} <Icon name="arrow" /></button></div></section>}
          </aside>
        </div>

        {error && <p className="lobby-page__error" role="alert"><Icon name="spark" />{error}</p>}
        {notice && <p className="lobby-page__notice" role="status">{notice}</p>}
        {loading && <div className="lobby-loading" role="status"><span className="create-spinner" />Opening the screening room…</div>}
        <footer className="lobby-footer"><span>FLICK2GETHER / BEFORE THE SCREENING</span><button type="button" onClick={onHome}>Leave lobby <Icon name="arrow" /></button><span>YOUR SCREEN / YOUR PEOPLE</span></footer>
      </div>
      <audio ref={media.speakerAudioRef} className="lobby-audio-test" aria-hidden="true" />
    </section>
  );
}

function ParticipantRow({ participant, current }: { participant: LobbyParticipant; current: boolean }) {
  return (
    <li className="lobby-participant">
      <span className="lobby-participant__avatar">{initials(participant.displayName)}</span>
      <span className="lobby-participant__name"><strong>{participant.displayName}{current && <small>YOU</small>}</strong><span>{participant.role === 'host' ? 'Host' : participant.ready ? 'Ready for the film' : 'Getting settled'}</span></span>
      <span className="lobby-participant__states" aria-label={`${participant.cameraEnabled ? 'Camera on' : 'Camera off'}; ${participant.microphoneEnabled ? 'Microphone on' : 'Microphone muted'}`}>
        <Icon name={participant.cameraEnabled ? 'camera' : 'camera-off'} /><Icon name={participant.microphoneEnabled ? 'mic' : 'mic-off'} />
      </span>
      {participant.role === 'host' && <span className="lobby-participant__host">HOST</span>}
    </li>
  );
}
