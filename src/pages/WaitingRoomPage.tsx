import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { getEndedRoom, getWaitingRoom, updateWaitingRoom, type LobbyAccess, type WaitingRoomState } from '../services/rooms';

function readAccess(): LobbyAccess | null {
  const query = new URLSearchParams(window.location.search);
  if (query.get('invite')) return { type: 'invite', credential: query.get('invite')! };
  if (query.get('code')) return { type: 'code', credential: query.get('code')! };
  if (query.get('host')) return { type: 'host', credential: query.get('host')! };
  return null;
}

function readParticipantToken(roomId: string) {
  try { return window.localStorage.getItem(`flick2gether-lobby-token:${roomId}`) || window.sessionStorage.getItem(`flick2gether-lobby-token:${roomId}`) || ''; }
  catch { return ''; }
}

export function WaitingRoomPage({ roomId, onHome, onNavigate }: { roomId: string; onHome: () => void; onNavigate: (path: string) => void }) {
  const [access] = useState(readAccess);
  const [participantToken] = useState(() => readParticipantToken(roomId));
  const [snapshot, setSnapshot] = useState<WaitingRoomState | null>(null);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState<'connected' | 'reconnecting'>('reconnecting');
  const [retrying, setRetrying] = useState(false);
  const busyRef = useRef(false);
  const accessQuery = access ? `?${access.type}=${encodeURIComponent(access.credential)}` : '';

  const applySnapshot = useCallback((next: WaitingRoomState) => {
    setSnapshot(next);
    setConnection('connected');
    setError('');
    if (next.room.status === 'ended' || next.room.status === 'expired') {
      onNavigate(`/room/${encodeURIComponent(roomId)}/ended${accessQuery}`);
      return;
    }
    if (next.participant.admission === 'admitted' && next.room.status === 'active') {
      onNavigate(`/room/${encodeURIComponent(roomId)}${accessQuery}`);
    }
  }, [accessQuery, onNavigate, roomId]);

  const refresh = useCallback(async (signal?: AbortSignal, heartbeat = true) => {
    if (!access || !participantToken || busyRef.current) return;
    busyRef.current = true;
    try {
      const next = heartbeat
        ? await updateWaitingRoom({ roomId, access, participantToken, action: 'heartbeat', signal })
        : await getWaitingRoom(roomId, access, participantToken, signal);
      if (!signal?.aborted) applySnapshot(next);
    } catch (cause) {
      if (signal?.aborted) return;
      setConnection('reconnecting');
      const message = cause instanceof Error ? cause.message : 'The room connection was interrupted.';
      setError(message);
      if (/guest session|no longer available|ended/i.test(message)) {
        try {
          const ended = await getEndedRoom(roomId, access, signal);
          if (!signal?.aborted && (ended.room.status === 'ended' || ended.room.status === 'expired' || ended.canRejoin)) {
            onNavigate(`/room/${encodeURIComponent(roomId)}/ended${accessQuery}`);
          }
        } catch {
          if (!signal?.aborted && /no longer available/i.test(message)) setError('This screening room is no longer available.');
        }
      }
    } finally {
      busyRef.current = false;
    }
  }, [access, accessQuery, applySnapshot, onNavigate, participantToken, roomId]);

  useEffect(() => {
    if (!access) { setError('This invitation is missing its room access. Open the link shared by the host.'); return undefined; }
    if (!participantToken) { setError('Your room session could not be found. Return to the lobby to join again.'); return undefined; }
    const controller = new AbortController();
    void refresh(controller.signal, false);
    const timer = window.setInterval(() => void refresh(controller.signal), 2600);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(controller.signal); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [access, participantToken, refresh]);

  async function requestAgain() {
    if (!access || !participantToken || retrying) return;
    setRetrying(true);
    setError('');
    try {
      const next = await updateWaitingRoom({ roomId, access, participantToken, action: 'retry' });
      applySnapshot(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your request could not be sent again.');
    } finally {
      setRetrying(false);
    }
  }

  const rejected = snapshot?.participant.admission === 'rejected';
  const admitted = snapshot?.participant.admission === 'admitted';
  const active = snapshot?.room.status === 'active';

  return (
    <section className={`waiting-page${admitted ? ' is-admitted' : ''}${rejected ? ' is-rejected' : ''}`} aria-labelledby="waiting-title">
      <div className="waiting-page__grain" aria-hidden="true" />
      <header className="waiting-header">
        <button className="waiting-brand" type="button" onClick={onHome} aria-label="Return to Flick2gether home"><span className="waiting-brand__seal">F<span>2</span></span><span>flick<span>2</span>gether</span></button>
        <div className="waiting-room-label"><span>PRIVATE SCREENING</span><strong>{snapshot?.room.name || 'Your screening'}</strong></div>
        <span className={`waiting-connection${connection === 'reconnecting' ? ' is-reconnecting' : ''}`}><i />{connection === 'connected' ? 'ROOM LINKED' : 'RECONNECTING'}</span>
      </header>

      <div className="waiting-content">
        <div className="waiting-atmosphere" aria-hidden="true">
          <div className="waiting-door"><span className="waiting-door__light" /><span className="waiting-door__handle" /></div>
          <span className="waiting-atmosphere__floor" />
        </div>
        <div className="waiting-copy">
          <p className="create-eyebrow"><span />{rejected ? 'A NOTE FROM THE HOST' : admitted ? 'INSIDE THE LOUNGE' : 'JUST OUTSIDE THE SCREENING'}</p>
          <h1 id="waiting-title">{rejected ? <>The host couldn’t<br /><em>let you in.</em></> : admitted ? <>You’re in. Make<br /><em>yourself comfortable.</em></> : <>You’re on the<br /><em>guest list.</em></>}</h1>
          <p className="waiting-copy__body">{rejected
            ? 'This screening is private. You can ask the host to send a fresh invitation if another seat becomes available.'
            : admitted
              ? 'You’ve been admitted. The host will start the screening shortly.'
              : active
                ? 'The screening has begun. Your request is still with the host; you’ll enter once they welcome you in.'
                : 'The host has been notified. You’ll be let in as soon as they welcome you.'}</p>

          <div className={`waiting-ticket${rejected ? ' is-closed' : ''}`}>
            <div className="waiting-ticket__seal">{rejected ? '—' : <><span>F</span><small>2</small></>}</div>
            <div className="waiting-ticket__info"><span>{admitted ? 'YOUR SEAT IS SAVED' : rejected ? 'INVITATION CLOSED' : 'THE ROOM IS READYING'}</span><strong>{snapshot?.room.name || 'Private screening'}</strong><small>{admitted ? `Host · ${snapshot?.host?.displayName || 'Your host'}` : rejected ? 'You can return home or ask to try again.' : `Host · ${snapshot?.host?.displayName || 'Your host'}`}</small></div>
            <div className="waiting-ticket__perforation" aria-hidden="true" />
            <div className="waiting-ticket__status"><span className="waiting-status-light" /><strong>{rejected ? 'DECLINED' : admitted ? 'ADMITTED' : 'AWAITING'}</strong><small>{snapshot ? `${snapshot.participantCount.toString().padStart(2, '0')} IN THE ROOM` : 'CHECKING ROOM'}</small></div>
          </div>

          {error && <p className="waiting-error" role="alert">{error}</p>}
          {rejected ? <div className="waiting-actions"><button className="ticket-button ticket-button--light" type="button" onClick={() => void requestAgain()} disabled={retrying}>{retrying ? 'Sending request…' : 'Request access again'} <Icon name="arrow" /></button><button className="waiting-secondary" type="button" onClick={onHome}>Return home</button></div>
            : <div className="waiting-actions"><button className="waiting-secondary" type="button" onClick={onHome}>Leave the room <Icon name="arrow" /></button></div>}
          <p className="waiting-reassurance" role="status"><span className="waiting-status-light" />{connection === 'connected' ? rejected ? 'Your room link stays private.' : 'Stay here. We’ll let you know when the room changes.' : 'The connection paused. We’re checking the room again.'}</p>
        </div>
      </div>

      <footer className="waiting-footer"><span>FLICK2GETHER / A ROOM FOR YOUR PEOPLE</span><span>{active && !admitted ? 'SCREENING IN PROGRESS' : admitted ? 'SEAT SAVED' : 'THE DOOR IS WITH THE HOST'}</span><span>ONE SCREEN / YOUR PEOPLE</span></footer>
    </section>
  );
}
