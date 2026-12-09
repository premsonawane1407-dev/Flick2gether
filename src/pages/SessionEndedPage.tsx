import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { getEndedRoom, reopenRoom, validateRoomRejoin, type EndedRoomState, type LobbyAccess } from '../services/rooms';

function readAccess(): LobbyAccess | null {
  const query = new URLSearchParams(window.location.search);
  if (query.get('host')) return { type: 'host', credential: query.get('host')! };
  if (query.get('invite')) return { type: 'invite', credential: query.get('invite')! };
  if (query.get('code')) return { type: 'code', credential: query.get('code')! };
  return null;
}

export function SessionEndedPage({ roomId, onHome, onNavigate }: { roomId: string; onHome: () => void; onNavigate: (path: string) => void }) {
  const [access] = useState(readAccess);
  const [snapshot, setSnapshot] = useState<EndedRoomState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<'connected' | 'reconnecting'>('reconnecting');
  const [error, setError] = useState('');
  const accessQuery = access ? `?${access.type}=${encodeURIComponent(access.credential)}` : '';

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!access) { setLoading(false); setError('This page needs the private room link.'); return; }
    try {
      const latest = await getEndedRoom(roomId, access, signal);
      if (signal?.aborted) return;
      setSnapshot(latest);
      setConnection('connected');
      setError('');
      setLoading(false);
    } catch (cause) {
      if (signal?.aborted) return;
      setConnection('reconnecting');
      setError(cause instanceof Error ? cause.message : 'The room status could not be checked.');
      setLoading(false);
    }
  }, [access, roomId]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = window.setInterval(() => void refresh(controller.signal), 2800);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(controller.signal); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [refresh]);

  async function reopen() {
    if (!access || access.type !== 'host' || busy) return;
    setBusy(true);
    setError('');
    try {
      await reopenRoom({ roomId, credential: access.credential });
      onNavigate(`/room/${encodeURIComponent(roomId)}/lobby?host=${encodeURIComponent(access.credential)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This room could not be reopened.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function rejoin() {
    if (!access || busy) return;
    setBusy(true);
    setError('');
    try {
      await validateRoomRejoin({ roomId, access });
      onNavigate(`/room/${encodeURIComponent(roomId)}/lobby${accessQuery}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The room is no longer open for rejoining.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const unavailable = !snapshot && /no longer available|invalid|needs the private/i.test(error);
  const reopened = Boolean(snapshot?.room.reopenedAt && snapshot.room.status !== 'ended' && snapshot.room.status !== 'expired');
  const canRejoin = Boolean(snapshot?.canRejoin);
  const expired = snapshot?.room.status === 'expired' || snapshot?.room.endReason === 'expired';
  const isClosed = snapshot?.room.status === 'ended' || snapshot?.room.status === 'expired';
  const title = unavailable ? <>This room is no longer<br /><em>available.</em></> : reopened && !canRejoin && snapshot?.viewerRole === 'guest' ? <>The theater is<br /><em>at capacity.</em></> : reopened ? <>The theater is<br /><em>open again.</em></> : expired ? <>This screening<br /><em>has ended.</em></> : <>That’s a<br /><em>wrap.</em></>;
  const body = unavailable
    ? 'This screening room can’t be accessed anymore. You can start another movie night whenever you’re ready.'
    : reopened && !canRejoin && snapshot?.viewerRole === 'guest'
      ? 'The host has reopened this room, but all guest seats are currently taken. This page will update if a seat opens.'
      : reopened
        ? 'The host has reopened the room. You can return to the lobby and settle in again.'
      : expired
        ? 'This room reached its time limit. You can start a new movie night whenever you’re ready.'
        : 'The host has ended this screening. Thanks for spending the evening together.';

  return (
    <section className={`ended-page${reopened ? ' is-reopened' : ''}${unavailable ? ' is-unavailable' : ''}`} aria-labelledby="ended-title">
      <div className="ended-page__grain" aria-hidden="true" />
      <header className="ended-header">
        <button className="waiting-brand" type="button" onClick={onHome} aria-label="Return to Flick2gether home"><span className="waiting-brand__seal">F<span>2</span></span><span>flick<span>2</span>gether</span></button>
        <div className="ended-room-label"><span>AFTER THE SCREENING</span><strong>{snapshot?.room.name || 'A room for your people'}</strong></div>
        <span className={`waiting-connection${connection === 'reconnecting' ? ' is-reconnecting' : ''}`}><i />{connection === 'connected' ? 'ROOM LINKED' : 'CHECKING ROOM'}</span>
      </header>

      <div className="ended-content" aria-live="polite">
        <div className="ended-visual" aria-hidden="true"><span className="ended-visual__lamp" /><span className="ended-visual__beam" /><span className="ended-visual__seat" /><span className="ended-visual__curtain" /></div>
        <div className="ended-copy">
          <p className="create-eyebrow"><span />{unavailable ? 'ROOM ACCESS' : reopened ? 'WELCOME BACK' : expired ? 'SESSION COMPLETE' : 'CLOSING CREDITS'}</p>
          <h1 id="ended-title">{title}</h1>
          <p className="ended-copy__body">{loading ? 'Checking the room’s latest state…' : body}</p>
          <div className="ended-ticket">
            <span className="ended-ticket__mark">F<span>2</span></span>
            <div><span>{reopened ? 'ROOM REOPENED' : expired ? 'SESSION EXPIRED' : unavailable ? 'ROOM CLOSED' : 'SCREENING COMPLETE'}</span><strong>{snapshot?.room.name || 'Flick2gether'}</strong><small>{snapshot?.hostName ? `Hosted by ${snapshot.hostName}` : 'One screen. Your people.'}</small></div>
            <span className="ended-ticket__stamp">{reopened ? canRejoin ? 'OPEN' : 'FULL' : isClosed ? 'ENDED' : '—'}</span>
          </div>

          {error && !unavailable && <p className="ended-error" role="alert">{error}</p>}
          <div className="ended-actions">
            {reopened && canRejoin && snapshot?.viewerRole === 'host' && <button className="ticket-button ticket-button--light" type="button" onClick={() => void rejoin()} disabled={busy || loading}><span>{busy ? 'Returning…' : 'Return to the lobby'}</span><Icon name="arrow" /></button>}
            {reopened && canRejoin && snapshot?.viewerRole === 'guest' && <button className="ticket-button ticket-button--light" type="button" onClick={() => void rejoin()} disabled={busy || loading}><span>{busy ? 'Checking your seat…' : 'Rejoin the room'}</span><Icon name="arrow" /></button>}
            {isClosed && snapshot?.viewerRole === 'host' && <button className="ticket-button ticket-button--light" type="button" onClick={() => void reopen()} disabled={busy || loading}><span>{busy ? 'Opening the room…' : 'Reopen this room'}</span><Icon name="arrow" /></button>}
            <button className={reopened ? 'ended-secondary' : 'ticket-button ticket-button--light'} type="button" onClick={() => onNavigate('/create')}>Create another room {!reopened && <Icon name="arrow" />}</button>
            <button className="ended-home" type="button" onClick={onHome}>Return home <Icon name="arrow" /></button>
          </div>
          {reopened && snapshot?.viewerRole === 'guest' && <p className="ended-reassurance">{canRejoin ? 'You’ll pass through the room’s usual setup and approval steps.' : 'We’ll keep checking for an available seat.'}</p>}
          {isClosed && snapshot?.viewerRole === 'guest' && <p className="ended-reassurance">If the host opens the room again, this page will update on its own.</p>}
        </div>
      </div>

      <footer className="ended-footer"><span>FLICK2GETHER / THANKS FOR WATCHING</span><span>{snapshot?.room.endedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(snapshot.room.endedAt)) : 'A NIGHT WELL SPENT'}</span><span>© 2026 FLICK2GETHER</span></footer>
    </section>
  );
}
