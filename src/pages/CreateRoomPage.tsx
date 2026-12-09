import { useId, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { createRoom, type CreatedRoom } from '../services/rooms';

const capacities = [2, 4, 6, 8, 10];

type CreateRoomPageProps = {
  onHome: () => void;
  onEnterRoom: (path: string) => void;
};

export function CreateRoomPage({ onHome, onEnterRoom }: CreateRoomPageProps) {
  const nameInputId = useId();
  const codeJoinId = useId();
  const approvalId = useId();
  const [roomName, setRoomName] = useState('');
  const [capacity, setCapacity] = useState(6);
  const [allowCodeJoin, setAllowCodeJoin] = useState(true);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<CreatedRoom | null>(null);
  const [copied, setCopied] = useState<'link' | 'code' | ''>('');

  const previewName = roomName.trim() || 'A night in, together';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmedName = roomName.trim();
    if (!trimmedName) {
      setError('Give your screening a name first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await createRoom({
        roomName: trimmedName,
        privacy: 'private',
        maxParticipants: capacity,
        allowCodeJoin,
        requiresApproval,
      });
      try {
        window.sessionStorage.setItem(`flick2gether-invite:${result.room.id}`, result.invitationUrl);
      } catch {
        // The invite still remains available on this screen if browser storage is unavailable.
      }
      setCreated(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We couldn’t create that room. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, kind: 'link' | 'code') {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setError('Clipboard access is unavailable. Select and copy the text instead.');
    }
  }

  async function shareInvite() {
    if (!created) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: created.room.name, text: 'Join my Flick2gether screening.', url: created.invitationUrl });
      } catch (cause) {
        if (cause instanceof Error && cause.name !== 'AbortError') setError('Sharing is unavailable here. Copy the invitation link instead.');
      }
      return;
    }
    await copy(created.invitationUrl, 'link');
  }

  return (
    <section className="create-page" aria-labelledby="create-title">
      <div className="create-page__grain" aria-hidden="true" />
      <div className="create-page__stripe" aria-hidden="true" />
      <div className="create-page__inner">
        {created ? (
          <div className="create-success" aria-live="polite">
            <div className="create-success__copy">
              <p className="create-eyebrow"><span />YOUR PRIVATE SCREENING</p>
              <h1 id="create-title">Your room<br /><em>is ready.</em></h1>
              <p className="create-intro">Now all that’s missing is everyone else.</p>
              {created.room.requiresApproval && <p className="create-approval-note">Guests will wait here until you welcome them in.</p>}
              <div className="create-success__invite">
                <span className="create-label">INVITATION LINK</span>
                <div className="create-success__link"><span>{created.invitationUrl}</span><button type="button" onClick={() => void copy(created.invitationUrl, 'link')} aria-label="Copy invitation link"><Icon name={copied === 'link' ? 'check' : 'copy'} /><span>{copied === 'link' ? 'Copied' : 'Copy link'}</span></button></div>
              </div>
              {created.room.allowCodeJoin ? <div className="create-success__code-row">
                <div><span className="create-label">ROOM CODE</span><strong className="create-success__code">{created.room.roomCode}</strong></div>
                <button className="create-copy-code" type="button" onClick={() => void copy(created.room.roomCode, 'code')} aria-label="Copy room code"><Icon name={copied === 'code' ? 'check' : 'copy'} /><span>{copied === 'code' ? 'Copied' : 'Copy code'}</span></button>
              </div> : <p className="create-code-disabled">Code entry is off. Share the private invitation link instead.</p>}
              <div className="create-success__actions">
                <button className="ticket-button ticket-button--light" type="button" onClick={() => onEnterRoom(created.roomPath)}>Enter your room <Icon name="arrow" /></button>
                <button className="create-share" type="button" onClick={() => void shareInvite()}><Icon name="share" />Share invite</button>
              </div>
              <button className="create-back-link" type="button" onClick={onHome}>Back to Flick2gether</button>
            </div>
            <InvitationPreview name={created.room.name} capacity={created.room.maxParticipants} code={created.room.allowCodeJoin ? created.room.roomCode : undefined} />
          </div>
        ) : (
          <>
            <header className="create-heading">
              <p className="create-eyebrow"><span />YOUR PRIVATE SCREENING</p>
              <h1 id="create-title">Let’s set<br /><em>the scene.</em></h1>
              <p className="create-intro">Create a room, invite your people, and enjoy something together.</p>
            </header>

            <div className="create-layout">
              <form className="create-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
                <div className="create-form__section">
                  <div className="create-section-heading"><span className="create-section-icon"><Icon name="ticket" /></span><div><span className="create-label">ROOM NAME</span><p>Give tonight a name.</p></div><span className="create-section-number">01</span></div>
                  <label className="create-name-label" htmlFor={nameInputId}>Name your screening</label>
                  <div className="create-name-wrap"><input id={nameInputId} name="roomName" type="text" value={roomName} onChange={(event) => { setRoomName(event.target.value.slice(0, 40)); setError(''); }} onBlur={() => setRoomName((value) => value.trim())} placeholder="Friday movie night" maxLength={40} autoComplete="off" required aria-describedby="room-name-note room-name-count" /><span id="room-name-count" className="create-character-count">{roomName.length}/40</span></div>
                  <p id="room-name-note" className="create-help">A little title for the evening.</p>
                </div>

                <div className="create-form__rule" />

                <div className="create-form__section">
                  <div className="create-section-heading"><span className="create-section-icon"><Icon name="lock" /></span><div><span className="create-label">WHO CAN JOIN?</span><p>Keep the room close.</p></div><span className="create-section-number">02</span></div>
                  <div className="create-privacy-options" role="radiogroup" aria-label="Room privacy">
                    <button className="create-privacy-option is-selected" type="button" role="radio" aria-checked="true" aria-label="Private room. Just your invited people.">
                      <span className="create-option-icon"><Icon name="lock" /></span><span className="create-privacy-option__text"><strong>Private room</strong><small>Just your invited people.</small></span><span className="create-radio-dot" />
                    </button>
                    <button className="create-privacy-option is-unavailable" type="button" role="radio" aria-checked="false" aria-disabled="true" disabled aria-describedby="public-room-note">
                      <span className="create-option-icon"><Icon name="globe" /></span><span className="create-privacy-option__text"><strong>Public room</strong><small id="public-room-note">Room discovery isn’t available yet.</small></span><span className="create-radio-dot" />
                    </button>
                  </div>
                  <p className="create-help create-help--privacy">Your private room won’t appear in discovery.</p>
                </div>

                <div className="create-form__rule" />

                <div className="create-form__section">
                  <div className="create-section-heading"><span className="create-section-icon"><Icon name="users" /></span><div><span className="create-label">ROOM CAPACITY</span><p>How many seats to save?</p></div><span className="create-section-number">03</span></div>
                  <div className="create-capacities" role="radiogroup" aria-label="Room capacity, including host">
                    {capacities.map((value) => <button className={capacity === value ? 'create-capacity is-selected' : 'create-capacity'} type="button" role="radio" aria-checked={capacity === value} key={value} onClick={() => setCapacity(value)}><strong>{value}</strong><span>seats</span></button>)}
                  </div>
                  <p className="create-help">Includes you, the host. Up to 10 people per room.</p>
                </div>

                <div className="create-form__rule" />

                <div className="create-settings">
                  <button className="create-settings__toggle" type="button" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(value => !value)}><span>Room preferences</span><span className="create-settings__sub">{settingsOpen ? 'Hide' : 'Two options'}</span><span className={settingsOpen ? 'create-settings__chevron is-open' : 'create-settings__chevron'}>⌄</span></button>
                  {settingsOpen && <div className="create-settings__body">
                    <label className="create-toggle" htmlFor={codeJoinId}><span><strong>Allow joining with a room code</strong><small>{allowCodeJoin ? 'Guests can enter the lobby with the code.' : 'Guests will need the private invitation link.'}</small></span><input id={codeJoinId} type="checkbox" checked={allowCodeJoin} onChange={(event) => setAllowCodeJoin(event.target.checked)} /><span className="create-toggle__track" aria-hidden="true" /></label>
                    <label className="create-toggle" htmlFor={approvalId}><span><strong>Ask before admitting guests</strong><small>{requiresApproval ? 'Guests wait until you let them into the room.' : 'Invited guests can join the lobby directly.'}</small></span><input id={approvalId} type="checkbox" checked={requiresApproval} onChange={(event) => setRequiresApproval(event.target.checked)} /><span className="create-toggle__track" aria-hidden="true" /></label>
                  </div>}
                </div>

                {error && <p className="create-error" role="alert"><Icon name="spark" />{error}</p>}
                <button className="ticket-button ticket-button--light create-submit" type="submit" disabled={busy}><span>{busy ? 'Preparing your room…' : 'Create my room'}</span>{busy ? <span className="create-spinner" aria-hidden="true" /> : <Icon name="arrow" />}</button>
                <p className="create-form__footnote"><Icon name="lock" />Your screening stays private to the people you invite.</p>
              </form>

              <aside className="create-preview-column" aria-label="Live invitation preview">
                <div className="create-preview-column__heading"><span>THE INVITATION</span><span>LIVE PREVIEW</span></div>
                <InvitationPreview name={previewName} capacity={capacity} />
                <p className="create-preview-note">A little room for a good story.</p>
                <div className="create-preview-column__footer"><span>PRIVATE BY INVITE</span><span>ONE SCREEN / YOUR PEOPLE</span></div>
              </aside>
            </div>
          </>
        )}
        <footer className="create-footer"><span>FLICK2GETHER / A ROOM FOR YOUR PEOPLE</span><button type="button" onClick={onHome}>Return to the beginning ↑</button><span>© 2026 FLICK2GETHER</span></footer>
      </div>
    </section>
  );
}

function InvitationPreview({ name, capacity, code }: { name: string; capacity: number; code?: string }) {
  return (
    <div className="invitation-preview">
      <div className="invitation-preview__image" />
        <video className="invitation-preview__video" src="/assets/previews/preview-01.mp4" poster="/assets/midnight-marquee.png" muted loop autoPlay playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
      <div className="invitation-preview__shade" />
      <div className="invitation-preview__frame">
        <div className="invitation-preview__top"><span>FLICK2GETHER</span><span>PRIVATE SCREENING</span></div>
        <span className="invitation-preview__seal">F<span>2</span></span>
        <div className="invitation-preview__details"><span className="create-label">YOU’RE INVITED TO</span><h2>{name}</h2><div className="invitation-preview__meta"><span><Icon name="lock" />Private</span><span><Icon name="users" />{capacity} seats</span></div></div>
        <div className="invitation-preview__bottom"><span>ONE SCREEN<br /><strong>YOUR PEOPLE</strong></span><span>{code ? `CODE / ${code}` : 'PRIVATE / LINK ONLY'}</span></div>
      </div>
      <span className="invitation-preview__ready"><i />READY TO CREATE</span>
    </div>
  );
}
