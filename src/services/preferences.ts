const DEFAULT_NAME_KEY = 'flick2gether-default-display-name';
const CAMERA_KEY = 'flick2gether-preferred-camera';
const MICROPHONE_KEY = 'flick2gether-preferred-microphone';
const SPEAKER_KEY = 'flick2gether-preferred-speaker';
const MENU_SOUND_KEY = 'flick2gether-menu-sound';

function read(key: string) {
  try { return window.localStorage.getItem(key) || ''; } catch { return ''; }
}

function write(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* Preferences stay optional when storage is unavailable. */ }
}

export function getDefaultDisplayName() { return read(DEFAULT_NAME_KEY); }
export function saveDefaultDisplayName(value: string) { write(DEFAULT_NAME_KEY, value.trim().slice(0, 32)); }
export function getPreferredDevice(kind: 'camera' | 'microphone' | 'speaker') {
  return read(kind === 'camera' ? CAMERA_KEY : kind === 'microphone' ? MICROPHONE_KEY : SPEAKER_KEY);
}
export function savePreferredDevice(kind: 'camera' | 'microphone' | 'speaker', deviceId: string) {
  write(kind === 'camera' ? CAMERA_KEY : kind === 'microphone' ? MICROPHONE_KEY : SPEAKER_KEY, deviceId);
}
export function getMenuSoundEnabled() { return read(MENU_SOUND_KEY) !== 'off'; }
export function saveMenuSoundEnabled(enabled: boolean) { write(MENU_SOUND_KEY, enabled ? 'on' : 'off'); }
