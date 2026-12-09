import { useEffect, useState, type CSSProperties } from 'react';
import { Icon } from '../components/Icon';
import { useLobbyMedia } from '../hooks/useLobbyMedia';
import { getDefaultDisplayName, getMenuSoundEnabled, saveDefaultDisplayName, saveMenuSoundEnabled } from '../services/preferences';

type Section = 'profile' | 'devices' | 'notifications' | 'privacy' | 'account';

const sections: { id: Section; title: string; note: string; icon: 'users' | 'camera' | 'signal' | 'lock' | 'settings' }[] = [
  { id: 'profile', title: 'Profile', note: 'The name your friends see', icon: 'users' },
  { id: 'devices', title: 'Devices', note: 'Camera, mic & output', icon: 'camera' },
  { id: 'notifications', title: 'Notifications', note: 'What can reach you', icon: 'signal' },
  { id: 'privacy', title: 'Privacy', note: 'What the room can see', icon: 'lock' },
  { id: 'account', title: 'Account', note: 'Identity & access', icon: 'settings' },
];

function playMenuBeep() {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(740, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(520, context.currentTime + .045);
    gain.gain.setValueAtTime(.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(.025, context.currentTime + .006);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + .055);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + .06);
    oscillator.addEventListener('ended', () => void context.close(), { once: true });
  } catch { /* The menu remains usable when Web Audio is unavailable. */ }
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'F2';
}

export function SettingsPage({ onHome }: { onHome: () => void }) {
  const [section, setSection] = useState<Section>(() => {
    const candidate = window.location.hash.slice(1);
    return sections.some(item => item.id === candidate) ? candidate as Section : 'profile';
  });
  const [name, setName] = useState(getDefaultDisplayName);
  const [savedName, setSavedName] = useState(getDefaultDisplayName);
  const [profileMessage, setProfileMessage] = useState('');
  const [menuSound, setMenuSound] = useState(getMenuSoundEnabled);
  const media = useLobbyMedia();

  useEffect(() => {
    window.history.replaceState({}, '', `/settings#${section}`);
  }, [section]);

  function chooseSection(next: Section) {
    if (next === section) return;
    if (menuSound) playMenuBeep();
    setSection(next);
  }

  function saveProfile() {
    const clean = name.trim();
    if (!clean || clean.length > 32) {
      setProfileMessage('Choose a name between 1 and 32 characters.');
      return;
    }
    saveDefaultDisplayName(clean);
    setName(clean);
    setSavedName(clean);
    setProfileMessage('Your default name is saved on this browser.');
  }

  const sectionContent = (() => {
    if (section === 'profile') return <>
      <div className="settings-section-heading"><p className="create-eyebrow"><span />01 / YOUR PRESENCE</p><h1>Your <em>profile.</em></h1><p>The name your friends will see when you join a screening.</p></div>
      <div className="settings-profile-row">
        <div className="settings-avatar" aria-hidden="true">{initials(savedName || name)}</div>
        <div><span className="settings-overline">DEFAULT DISPLAY NAME</span><strong>{savedName || 'Not set yet'}</strong><small>Initials make your room marker. Profile photos need account storage, which this build doesn’t have.</small></div>
      </div>
      <label className="settings-field"><span>Display name</span><input value={name} onChange={event => { setName(event.target.value.slice(0, 32)); setProfileMessage(''); }} onKeyDown={event => { if (event.key === 'Enter') saveProfile(); }} maxLength={32} autoComplete="nickname" placeholder="How should everyone know you?" aria-describedby="settings-profile-help" /><small id="settings-profile-help">Saved only in this browser. Room-specific names you already chose stay as they are.</small></label>
      <div className="settings-save-row"><button className="ticket-button ticket-button--light" type="button" onClick={saveProfile} disabled={!name.trim() || name.trim() === savedName}>Save profile <Icon name="arrow" /></button><span role="status" aria-live="polite">{profileMessage}</span></div>
    </>;

    if (section === 'devices') return <>
      <div className="settings-section-heading"><p className="create-eyebrow"><span />02 / BEFORE THE SHOW</p><h1>Your <em>devices.</em></h1><p>Set your preferred inputs. Nothing switches on until you ask it to.</p></div>
      <video ref={media.videoRef} className={`settings-camera-preview${media.cameraEnabled ? ' is-live' : ''}`} autoPlay muted playsInline aria-label="Your camera preview" />
      <div className="settings-device-list">
        <label className="settings-device-row"><span><strong>Camera</strong><small>{media.cameraEnabled ? 'Preview is on · only visible on this device' : 'Camera stays off until you test it'}</small></span><select aria-label="Preferred camera" value={media.cameraDeviceId} onChange={event => media.chooseCameraDevice(event.target.value)}><option value="">System default camera</option>{media.cameras.map((device, index) => <option key={device.deviceId || `camera-${index}`} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}</select><button type="button" className="settings-inline-button" onClick={() => media.cameraEnabled ? media.stopCamera() : void media.startCamera()}>{media.cameraEnabled ? 'Stop test' : 'Test camera'}</button></label>
        <label className="settings-device-row"><span><strong>Microphone</strong><small>{media.microphoneEnabled ? media.inputLevel > .08 ? 'Input detected' : 'Listening for input…' : 'Level test uses your real microphone'}</small></span><select aria-label="Preferred microphone" value={media.microphoneDeviceId} onChange={event => media.chooseMicrophoneDevice(event.target.value)}><option value="">System default microphone</option>{media.microphones.map((device, index) => <option key={device.deviceId || `microphone-${index}`} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select><button type="button" className="settings-inline-button" onClick={() => media.microphoneEnabled ? media.stopMicrophone() : void media.startMicrophone()}>{media.microphoneEnabled ? 'Stop test' : 'Test mic'}</button></label>
        {media.microphoneEnabled && <div className="settings-meter" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(media.inputLevel * 100)}>{Array.from({ length: 28 }, (_, index) => <i key={index} style={{ '--meter-level': Math.max(.08, Math.min(1, media.inputLevel * (.72 + ((index % 5) * .12)))) } as CSSProperties} />)}</div>}
        <div className="settings-device-row settings-device-row--speaker"><span><strong>Speaker</strong><small>{media.canSelectSpeaker ? media.speakerDevice?.label || 'Choose an output for the test tone' : 'Movie audio follows your system output in this build'}</small></span><span className="settings-device-actions">{media.canSelectSpeaker && <button type="button" className="settings-inline-button" onClick={() => void media.chooseSpeaker()}>Choose output</button>}{media.speakerDevice && <button type="button" className="settings-inline-button" onClick={() => void media.testSpeaker()}>Play test tone</button>}</span></div>
      </div>
      {(media.cameraError || media.microphoneError || media.speakerError) && <p className="settings-inline-error" role="alert">{[media.cameraError, media.microphoneError, media.speakerError].filter(Boolean).join(' ')}</p>}
      <p className="settings-device-note"><span className="settings-status-dot" />Preferences are saved on this browser. Camera and microphone previews stop when you leave this page.</p>
      <audio ref={media.speakerAudioRef} className="settings-audio-test" aria-hidden="true" />
    </>;

    if (section === 'notifications') return <>
      <div className="settings-section-heading"><p className="create-eyebrow"><span />03 / THE SIGNAL</p><h1>Room <em>signals.</em></h1><p>We’ll only show controls for notifications this build can actually send.</p></div>
      <div className="settings-notice"><span className="settings-notice__mark"><Icon name="signal" /></span><div><span className="settings-overline">NOT CONNECTED</span><strong>There are no email or browser push alerts yet.</strong><p>Room invitations are shared as links, and room updates appear while you’re inside the app. No notification preference is being hidden behind a toggle.</p></div></div>
      <label className="settings-sound-row"><span><strong>Menu confirmation sound</strong><small>A quiet tone when moving between these settings.</small></span><input type="checkbox" checked={menuSound} onChange={event => { setMenuSound(event.target.checked); saveMenuSoundEnabled(event.target.checked); }} /><span className="settings-switch" aria-hidden="true" /></label>
    </>;

    if (section === 'privacy') return <>
      <div className="settings-section-heading"><p className="create-eyebrow"><span />04 / WHAT OTHERS SEE</p><h1>Your <em>privacy.</em></h1><p>A clear look at what the current room experience shares.</p></div>
      <div className="settings-privacy-list"><article><span>01</span><div><strong>Your display name</strong><p>Room participants can see the name you choose in that room.</p></div><span className="settings-readonly">ROOM VISIBLE</span></article><article><span>02</span><div><strong>Camera & microphone</strong><p>They stay off unless you turn them on. This build’s lobby preview is local to your device.</p></div><span className="settings-readonly">YOU CONTROL</span></article><article><span>03</span><div><strong>Room access</strong><p>Screening rooms are private by invitation. There is no public profile discovery in this build.</p></div><span className="settings-readonly">INVITE ONLY</span></article></div>
    </>;

    return <>
      <div className="settings-section-heading"><p className="create-eyebrow"><span />05 / THIS BROWSER</p><h1>Your <em>account.</em></h1><p>Account actions should follow your real sign-in identity.</p></div>
      <div className="settings-notice"><span className="settings-notice__mark"><Icon name="settings" /></span><div><span className="settings-overline">NO SIGN-IN CONNECTED</span><strong>Flick2gether doesn’t have user accounts yet.</strong><p>Your room name and device preferences live in this browser. There’s no email, password, sign-out, or delete-account action to manage here.</p></div></div>
      <div className="settings-account-meta"><span>IDENTITY</span><strong>Room-by-room guest name</strong><small>No account provider configured</small></div>
    </>;
  })();

  return <section className="settings-page" aria-label="Flick2gether settings">
    <div className="settings-backdrop" aria-hidden="true" />
    <div className="settings-vignette" aria-hidden="true" />
    <div className="settings-shell">
      <div className="settings-topline"><button className="settings-back" type="button" onClick={onHome}><Icon name="arrow" />Back to the film</button><span>FLICK2GETHER / PLAYER CONFIGURATION</span><span className="settings-build-mark"><i /> LOCAL PROFILE</span></div>
      <div className="settings-title-row"><div><p className="create-eyebrow"><span />MAKE THE ROOM YOURS</p><h2>Before the <em>lights go down.</em></h2><p>Small adjustments for a more comfortable shared screen.</p></div><span className="settings-index">F<span>2</span><small>MENU / 01—05</small></span></div>
      <div className="settings-console">
        <nav className="settings-nav" aria-label="Settings sections">{sections.map((item, index) => <button key={item.id} type="button" className={section === item.id ? 'is-active' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={() => chooseSection(item.id)}><span className="settings-nav__number">0{index + 1}</span><Icon name={item.icon} /><span className="settings-nav__copy"><strong>{item.title}</strong><small>{item.note}</small></span><span className="settings-nav__arrow">›</span></button>)}</nav>
        <label className="settings-mobile-select"><span>SETTINGS MENU</span><select value={section} onChange={event => chooseSection(event.target.value as Section)}>{sections.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <div className="settings-panel" key={section} aria-live="polite">{sectionContent}</div>
      </div>
      <footer className="settings-footer"><span>ONE SCREEN / YOUR PEOPLE</span><span>YOUR PREFERENCES STAY ON THIS DEVICE</span><span>© 2026 FLICK2GETHER</span></footer>
    </div>
  </section>;
}
