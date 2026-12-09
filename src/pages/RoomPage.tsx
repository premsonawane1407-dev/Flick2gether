import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import { Track } from 'livekit-client';
import { Icon } from '../components/Icon';
import { useLobbyMedia } from '../hooks/useLobbyMedia';
import { useLiveKitCall } from '../hooks/useLiveKitCall';
import { AttachedRemoteAudio, AttachedRemoteVideo } from '../components/AttachedRemoteTrack';
import { getTheater, updateAdmission, updateTheater, type LobbyAccess, type RoomMessage, type TheaterAction, type TheaterState } from '../services/rooms';

const clips = [
  { id: 'preview-01', title: 'The marquee', note: 'A light before the story' },
  { id: 'preview-02', title: 'First light', note: 'The room settles in' },
  { id: 'preview-03', title: 'Between scenes', note: 'A pause, shared' },
  { id: 'preview-04', title: 'Last seat', note: 'The frame opens up' },
  { id: 'preview-05', title: 'After hours', note: 'One more scene' },
] as const;
const reactions = ['❤️', '😂', '😭', '😮', '👏', '🔥', '🍿'];
const stickers = ['🍿', '🎬', '🎟️', '✨', '❤️', '😂', '😭', '👏'];
type Panel = 'chat' | 'people' | 'info' | 'settings' | 'clips' | 'waiting' | 'room-settings' | 'layout' | 'invite' | null;
type RoomLayout = 'theater' | 'sidebar' | 'floating' | 'meeting';
type LocalMedia = { url: string; name: string; kind: 'video' | 'audio' | 'image' };

function getLocalMediaKind(file: File): LocalMedia['kind'] | null {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('image/')) return 'image';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (['mp4', 'm4v', 'mov', 'webm', 'ogv', 'mkv', 'avi', 'mpeg', 'mpg'].includes(extension || '')) return 'video';
  if (['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'flac'].includes(extension || '')) return 'audio';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp'].includes(extension || '')) return 'image';
  return null;
}

function readAccess(): LobbyAccess | null {
  const query = new URLSearchParams(window.location.search);
  if (query.get('host')) return { type: 'host', credential: query.get('host')! };
  if (query.get('invite')) return { type: 'invite', credential: query.get('invite')! };
  if (query.get('code')) return { type: 'code', credential: query.get('code')! };
  return null;
}

function readSession(key: string) {
  try { return window.sessionStorage.getItem(key) || ''; } catch { return ''; }
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'F2';
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const seconds = Math.floor(value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` : `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function relativeClock(createdAt: string) {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}

export function RoomPage({ roomId, onHome, onLobby }: { roomId: string; onHome: () => void; onLobby: (path: string) => void }) {
  const [access] = useState(readAccess);
  const [participantToken] = useState(() => readSession(`flick2gether-lobby-token:${roomId}`));
  const [theater, setTheater] = useState<TheaterState | null>(null);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState<'connected' | 'reconnecting'>('reconnecting');
  const [panel, setPanel] = useState<Panel>(null);
  const [roomLayout, setRoomLayout] = useState<RoomLayout>('theater');
  const [confirmAction, setConfirmAction] = useState<'leave' | 'end' | null>(null);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [localMedia, setLocalMedia] = useState<LocalMedia | null>(null);
  const [localPlaylist, setLocalPlaylist] = useState<File[]>([]);
  const [playlistIndex, setPlaylistIndex] = useState(0);
  const [imageReady, setImageReady] = useState(false);
  const [localMediaReady, setLocalMediaReady] = useState(false);
  const [localPlaying, setLocalPlaying] = useState(false);
  const [hostWaiting, setHostWaiting] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [volume, setVolume] = useState(0.8);
  const [buffering, setBuffering] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [chatText, setChatText] = useState('');
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState('');
  const [admissionBusy, setAdmissionBusy] = useState('');
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const controlsIdleTimerRef = useRef<number | null>(null);
  const movieRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const playbackRef = useRef<TheaterState['playback'] | null>(null);
  const serverOffsetRef = useRef(0);
  const media = useLobbyMedia();
  const liveCall = useLiveKitCall({
    enabled: theater?.room.status === 'active',
    roomId,
    access,
    participantToken,
    cameraStream: media.cameraStream,
    microphoneStream: media.microphoneStream,
    microphoneEnabled: media.microphoneEnabled,
  });

  const applySnapshot = useCallback((snapshot: TheaterState) => {
    setTheater(snapshot);
    serverOffsetRef.current = new Date(snapshot.serverTime).getTime() - Date.now();
    setConnection('connected');
    setActionError('');
  }, []);

  const accessQuery = useMemo(() => access ? `?${access.type}=${encodeURIComponent(access.credential)}` : '', [access]);
  const lobbyPath = `/room/${encodeURIComponent(roomId)}/lobby${accessQuery}`;

  const sendAction = useCallback(async (action: TheaterAction) => {
    if (!access) return null;
    try {
      const result = await updateTheater({ roomId, access, participantToken, action });
      applySnapshot(result);
      return result;
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'That action could not be completed.');
      return null;
    }
  }, [access, applySnapshot, participantToken, roomId]);

  function activePlayer() {
    return localMedia?.kind === 'audio' ? audioRef.current : movieRef.current;
  }

  useEffect(() => () => {
    if (localMedia?.url) URL.revokeObjectURL(localMedia.url);
  }, [localMedia?.url]);

  useEffect(() => {
    if (theater?.room.status !== 'ended' && theater?.room.status !== 'expired') return;
    onLobby(`/room/${encodeURIComponent(roomId)}/ended${accessQuery}`);
  }, [accessQuery, onLobby, roomId, theater?.room.status]);

  useEffect(() => {
    if (!access) {
      setError('This screening link is missing its private access. Open the invitation from the host.');
      return undefined;
    }
    let stopped = false;
    let busy = false;
    const refresh = async (heartbeat = false) => {
      if (busy || stopped) return;
      busy = true;
      try {
        const snapshot = heartbeat && theater?.room.status === 'active'
          ? await updateTheater({ roomId, access, participantToken, action: { type: 'heartbeat' } })
          : await getTheater(roomId, access, participantToken);
        if (!stopped) {
          applySnapshot(snapshot);
          setError('');
        }
      } catch (cause) {
        if (stopped) return;
        setConnection('reconnecting');
        if (!theater) setError(cause instanceof Error ? cause.message : 'The screening room could not be opened.');
      } finally {
        busy = false;
      }
    };
    void refresh();
    const pollTimer = window.setInterval(() => { void refresh(); }, 1400);
    const heartbeatTimer = window.setInterval(() => { void refresh(true); }, 8_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(pollTimer);
      window.clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [access, applySnapshot, participantToken, roomId, theater?.room.status]);

  useEffect(() => {
    playbackRef.current = theater?.playback || null;
  }, [theater?.playback]);

  const syncVideo = useCallback(() => {
    const video = movieRef.current;
    const playback = playbackRef.current;
    if (localMedia || !video || !playback || !playback.sourceId || video.readyState < 1) return;
    const serverNow = Date.now() + serverOffsetRef.current;
    const targetTime = playback.position + (playback.status === 'playing' ? Math.max(0, serverNow - Date.parse(playback.updatedAt)) / 1000 : 0);
    if (Math.abs(video.currentTime - targetTime) > 1.25) {
      try { video.currentTime = Math.max(0, Math.min(targetTime, Number.isFinite(video.duration) ? video.duration : targetTime)); } catch { /* The browser can reject seeks while metadata is loading. */ }
    }
    if (playback.status === 'playing' && video.paused) {
      void video.play().then(() => setPlaybackBlocked(false)).catch(() => setPlaybackBlocked(true));
    } else if (playback.status === 'paused' && !video.paused) {
      video.pause();
    }
  }, [localMedia]);

  useEffect(() => { syncVideo(); }, [syncVideo, localMedia, theater?.playback.sourceId, theater?.playback.status, theater?.playback.revision, theater?.serverTime]);

  useEffect(() => {
    if (movieRef.current) movieRef.current.volume = volume;
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume, theater?.playback.sourceId, localMedia?.url]);

  useEffect(() => {
    const video = movieRef.current;
    if (localMedia || !video || !theater?.playback.sourceId || theater.room.status !== 'active') return undefined;
    const onTimeUpdate = () => setCurrentTime(video.currentTime || 0);
    const onLoaded = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setBuffering(false);
      syncVideo();
    };
    const onWaiting = () => setBuffering(true);
    const onCanPlay = () => setBuffering(false);
    const onEnded = () => {
      setBuffering(false);
      if (theater.viewerRole === 'host') void sendAction({ type: 'pause', position: video.duration || video.currentTime });
    };
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('ended', onEnded);
    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('ended', onEnded);
    };
  }, [localMedia, syncVideo, theater?.playback.sourceId, theater?.room.status, theater?.viewerRole]);

  useEffect(() => {
    if (!localMedia || localMedia.kind === 'image') return undefined;
    const player = localMedia.kind === 'audio' ? audioRef.current : movieRef.current;
    if (!player) return undefined;
    const onTime = () => setCurrentTime(player.currentTime || 0);
    const onLoaded = () => {
      setDuration(Number.isFinite(player.duration) ? player.duration : 0);
      setBuffering(false);
      setLocalMediaReady(true);
    };
    const onWaiting = () => setBuffering(true);
    const onPlaying = () => { setBuffering(false); setLocalPlaying(true); };
    const onPause = () => setLocalPlaying(false);
    const onEnded = () => {
      setLocalPlaying(false);
      setBuffering(false);
      if (playlistIndex + 1 < localPlaylist.length) {
        void loadPlaylistFile(localPlaylist, playlistIndex + 1);
      } else {
        void sendAction({ type: 'pause', position: player.currentTime || 0 });
      }
    };
    player.addEventListener('timeupdate', onTime);
    player.addEventListener('loadedmetadata', onLoaded);
    player.addEventListener('waiting', onWaiting);
    player.addEventListener('playing', onPlaying);
    player.addEventListener('pause', onPause);
    player.addEventListener('ended', onEnded);
    return () => {
      player.removeEventListener('timeupdate', onTime);
      player.removeEventListener('loadedmetadata', onLoaded);
      player.removeEventListener('waiting', onWaiting);
      player.removeEventListener('playing', onPlaying);
      player.removeEventListener('pause', onPause);
      player.removeEventListener('ended', onEnded);
    };
  }, [localMedia?.kind, localMedia?.url, localPlaylist, playlistIndex, sendAction]);

  useEffect(() => {
    if (!theater?.messages.length) return;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [theater?.messages.length]);

  useEffect(() => {
    const onFullscreen = () => setExpanded(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  const isHost = theater?.viewerRole === 'host';
  const selectedClip = clips.find(clip => clip.id === theater?.playback.sourceId) || null;
  const remoteLocalFile = !localMedia && theater?.playback.sourceId === 'local-file';
  const sharedMovieTrack = liveCall.tracks.find(track => track.kind === Track.Kind.Video && track.name === 'f2-local-file-video');
  const remoteFileAudioTracks = liveCall.tracks.filter(track => track.kind === Track.Kind.Audio && track.name === 'f2-local-file-audio');
  const cameraTrackFor = (identity: string) => liveCall.tracks.find(track => track.identity === identity && track.source === Track.Source.Camera);
  const hasTimeMedia = Boolean(selectedClip || localMedia && localMedia.kind !== 'image' || remoteLocalFile);
  const hostPresent = theater?.participants.some(person => person.role === 'host') ?? true;
  const hostIsAway = theater?.viewerRole === 'guest' && !hostPresent;
  const progress = duration ? Math.min(100, (currentTime / duration) * 100) : 0;
  const playbackIsPlaying = localMedia ? localPlaying : theater?.playback.status === 'playing';

  useEffect(() => {
    if (!localMedia?.url) return undefined;
    return () => URL.revokeObjectURL(localMedia.url);
  }, [localMedia?.url]);

  useEffect(() => {
    const callRoom = liveCall.room;
    if (!callRoom || !isHost || !localMedia || theater?.room.status !== 'active') return undefined;
    let stream: MediaStream | null = null;
    if (localMedia.kind === 'image') {
      const image = imageRef.current;
      if (!imageReady || !image || !image.naturalWidth || !image.naturalHeight) return undefined;
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context || typeof canvas.captureStream !== 'function') {
        setMediaError('This browser can preview the image locally, but cannot share it with the room.');
        return undefined;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      stream = canvas.captureStream(1);
    } else {
      if (!localMediaReady) return undefined;
      const player = localMedia.kind === 'audio' ? audioRef.current : movieRef.current;
      const captureable = player as (HTMLMediaElement & { captureStream?: () => MediaStream; webkitCaptureStream?: () => MediaStream }) | null;
      const capture = captureable?.captureStream || captureable?.webkitCaptureStream;
      if (!captureable || !capture) {
        setMediaError('This browser can play the file locally, but cannot relay it directly. Try current Chrome, Edge, or Firefox.');
        return undefined;
      }
      try {
        stream = capture.call(captureable);
      } catch {
        setMediaError('This browser could not capture the local media for the room. Try a current Chrome, Edge, or Firefox browser.');
        return undefined;
      }
    }

    const mediaStream = stream;
    const broadcastTracks = mediaStream.getTracks().filter(track => track.kind === 'video' || track.kind === 'audio');
    if (!broadcastTracks.length) {
      setMediaError('The selected file did not provide a shareable audio or video track.');
      mediaStream.getTracks().forEach(track => track.stop());
      return undefined;
    }
    let cancelled = false;
    const publishedTracks = new Set<MediaStreamTrack>();
    const pendingPublications: Promise<void>[] = [];
    setMediaError('');
    for (const track of broadcastTracks) {
      const isVideo = track.kind === 'video';
      const name = isVideo ? 'f2-local-file-video' : 'f2-local-file-audio';
      const publication: Promise<void> = callRoom.localParticipant.publishTrack(track, {
        name,
        source: isVideo ? Track.Source.ScreenShare : Track.Source.ScreenShareAudio,
      }).then(async () => {
        if (cancelled) {
          await callRoom.localParticipant.unpublishTrack(track, false);
        } else {
          publishedTracks.add(track);
        }
      }).catch(cause => {
        if (!cancelled) setMediaError(cause instanceof Error ? cause.message : 'The local file could not be relayed to the room.');
      });
      pendingPublications.push(publication);
    }
    return () => {
      cancelled = true;
      void (async () => {
        await Promise.all(pendingPublications);
        await Promise.all(Array.from(publishedTracks, track => callRoom.localParticipant.unpublishTrack(track, false)));
        mediaStream.getTracks().forEach(track => track.stop());
      })();
    };
  }, [imageReady, isHost, liveCall.room, localMedia, localMediaReady, theater?.room.status]);

  const revealPlayerControls = useCallback(() => {
    setControlsVisible(true);
    if (controlsIdleTimerRef.current !== null) window.clearTimeout(controlsIdleTimerRef.current);
    controlsIdleTimerRef.current = playbackIsPlaying && !panel
      ? window.setTimeout(() => setControlsVisible(false), 2800)
      : null;
  }, [panel, playbackIsPlaying]);

  useEffect(() => {
    if (controlsIdleTimerRef.current !== null) window.clearTimeout(controlsIdleTimerRef.current);
    if (!controlsVisible || !playbackIsPlaying || panel) return undefined;
    controlsIdleTimerRef.current = window.setTimeout(() => setControlsVisible(false), 2800);
    return () => {
      if (controlsIdleTimerRef.current !== null) window.clearTimeout(controlsIdleTimerRef.current);
      controlsIdleTimerRef.current = null;
    };
  }, [controlsVisible, panel, playbackIsPlaying]);

  useEffect(() => {
    if (hostPresent) setHostWaiting(false);
  }, [hostPresent]);

  async function togglePlayback() {
    if (!theater || !isHost) return;
    if (localMedia) {
      const player = activePlayer();
      if (!player || localMedia.kind === 'image') return;
      if (player.paused) {
        try {
          await player.play();
          setPlaybackBlocked(false);
          await sendAction({ type: 'play', position: player.currentTime || 0 });
        }
        catch { setPlaybackBlocked(true); }
      } else {
        player.pause();
        await sendAction({ type: 'pause', position: player.currentTime || 0 });
      }
      return;
    }
    if (!movieRef.current || !selectedClip) return;
    if (movieRef.current.ended) {
      await sendAction({ type: 'seek', position: 0 });
      await sendAction({ type: 'play', position: 0 });
      return;
    }
    await sendAction({ type: theater.playback.status === 'playing' ? 'pause' : 'play', position: movieRef.current.currentTime });
  }

  async function commitSeek(position: number) {
    setScrubValue(null);
    if (!isHost || !duration) return;
    const nextTime = Math.max(0, Math.min(duration, position));
    const player = activePlayer();
    if (player) player.currentTime = nextTime;
    setCurrentTime(nextTime);
    await sendAction({ type: 'seek', position: nextTime });
  }

  async function selectLocalMedia(files?: FileList | File[] | null) {
    if (!files || !isHost) return;
    const queue = Array.from(files)
      .filter(file => getLocalMediaKind(file))
      .sort((left, right) => {
        const leftPath = (left as File & { webkitRelativePath?: string }).webkitRelativePath || left.name;
        const rightPath = (right as File & { webkitRelativePath?: string }).webkitRelativePath || right.name;
        return leftPath.localeCompare(rightPath, undefined, { numeric: true, sensitivity: 'base' });
      });
    if (!queue.length) {
      setActionError('Choose a folder or files containing a browser-playable video, audio file, or image.');
      return;
    }
    const loaded = await loadPlaylistFile(queue, 0);
    if (loaded) setLocalPlaylist(queue);
  }

  async function loadPlaylistFile(queue: File[], index: number) {
    const file = queue[index];
    const kind = file ? getLocalMediaKind(file) : null;
    if (!file || !kind || !isHost) return false;
    const sourceResult = await sendAction({ type: 'source', sourceId: 'local-file' });
    if (!sourceResult) return false;
    const url = URL.createObjectURL(file);
    setLocalMedia({ url, name: file.name, kind });
    setPlaylistIndex(index);
    setImageReady(false);
    setLocalMediaReady(false);
    setLocalPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setMediaError('');
    setPlaybackBlocked(false);
    setControlsVisible(true);
    setPanel(null);
    return true;
  }

  async function movePlaylist(delta: number) {
    const nextIndex = playlistIndex + delta;
    if (nextIndex < 0 || nextIndex >= localPlaylist.length) return;
    await loadPlaylistFile(localPlaylist, nextIndex);
  }

  async function chooseProjectClip(clipId: string) {
    const result = await sendAction({ type: 'source', sourceId: clipId });
    if (!result) return;
    setLocalMedia(null);
    setLocalPlaylist([]);
    setPlaylistIndex(0);
    setImageReady(false);
    setLocalPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setMediaError('');
    setBuffering(true);
    setPanel(null);
  }

  async function saveRoomSettings(update: Partial<Pick<TheaterState['room'], 'maxParticipants' | 'allowCodeJoin' | 'requiresApproval'>>) {
    if (!isHost || !theater || settingsSaving) return;
    setSettingsSaving(true);
    await sendAction({
      type: 'settings',
      maxParticipants: update.maxParticipants ?? theater.room.maxParticipants,
      allowCodeJoin: update.allowCodeJoin ?? theater.room.allowCodeJoin,
      requiresApproval: update.requiresApproval ?? theater.room.requiresApproval,
    });
    setSettingsSaving(false);
  }

  async function toggleFullscreen() {
    const target = stageRef.current?.closest('.theater-page');
    if (!target) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await target.requestFullscreen();
    } catch {
      setActionError('Full screen is not available in this browser.');
    }
  }

  async function sendChat(event?: FormEvent) {
    event?.preventDefault();
    const text = chatText.trim();
    if (!text || sending) return;
    setSending(true);
    const result = await sendAction({ type: 'chat', text });
    if (result) setChatText('');
    setSending(false);
  }

  async function copyRoomInvite() {
    const invite = readSession(`flick2gether-invite:${roomId}`);
    const value = invite || (access?.type === 'invite' ? window.location.href : '');
    if (!value) {
      setActionError('The private invitation is available from the host’s lobby.');
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1700);
    } catch {
      setActionError('Clipboard access is unavailable. Copy the invitation from the address bar.');
    }
  }

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(theater?.room.roomCode || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1700);
    } catch {
      setActionError('Clipboard access is unavailable. Copy the room code from the room panel.');
    }
  }

  async function handleAdmission(participantId: string, displayName: string, action: 'admit' | 'reject') {
    if (!access || access.type !== 'host' || admissionBusy) return;
    setAdmissionBusy(participantId);
    try {
      const result = await updateAdmission({ roomId, credential: access.credential, participantId, action });
      setTheater(current => current ? { ...current, room: result.room, participants: result.participants, pendingRequests: result.pendingRequests } : current);
      setActionError(action === 'admit' ? `${displayName} is in. They’ll see the room update shortly.` : `${displayName} can’t join this screening.`);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'That guest request could not be updated.');
    } finally {
      setAdmissionBusy('');
    }
  }

  async function leaveRoom(endForEveryone = false) {
    const result = await sendAction({ type: endForEveryone ? 'end' : 'leave' });
    if (endForEveryone && result) onLobby(`/room/${encodeURIComponent(roomId)}/ended${accessQuery}`);
    else if (!endForEveryone) onHome();
    setConfirmAction(null);
  }

  async function sendSticker(emoji: string) {
    const result = await sendAction({ type: 'chat', text: emoji });
    if (result) setStickerPickerOpen(false);
  }

  function onChatKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendChat();
    }
  }

  if (error && !theater) {
    return <section className="theater-entry" aria-labelledby="theater-entry-title"><div className="theater-entry__seal">F<span>2</span></div><p className="create-eyebrow"><span />PRIVATE SCREENING / ACCESS</p><h1 id="theater-entry-title">This seat<br /><em>isn’t ready.</em></h1><p role="alert">{error}</p><button type="button" className="theater-entry__button" onClick={() => onLobby(lobbyPath)}>Return to the lobby <Icon name="arrow" /></button></section>;
  }

  if (!theater) {
    return <section className="theater-entry" aria-live="polite"><div className="theater-entry__seal">F<span>2</span></div><p className="create-eyebrow"><span />FLICK2GETHER / PRIVATE SCREENING</p><h1>Opening the<br /><em>theater.</em></h1><span className="create-spinner" /></section>;
  }

  if (theater.room.status === 'lobby') {
    return <section className="theater-entry" aria-labelledby="theater-entry-title"><div className="theater-entry__seal">F<span>2</span></div><p className="create-eyebrow"><span />BEFORE THE SCREENING</p><h1 id="theater-entry-title">The room is<br /><em>still gathering.</em></h1><p>The host hasn’t started this screening yet. Head back to the lobby while everyone settles in.</p><button type="button" className="theater-entry__button" onClick={() => onLobby(lobbyPath)}>Return to the lobby <Icon name="arrow" /></button></section>;
  }

  return (
    <section className="theater-page" aria-label="Flick2gether movie theater">
      <div className="theater-page__grain" aria-hidden="true" />
      <input ref={fileInputRef} className="sr-only" type="file" multiple accept="video/*,audio/*,image/*" aria-label="Choose local media files" onChange={event => { void selectLocalMedia(event.currentTarget.files); event.currentTarget.value = ''; }} />
      <input ref={node => { folderInputRef.current = node; node?.setAttribute('webkitdirectory', ''); }} className="sr-only" type="file" multiple accept="video/*,audio/*,image/*" aria-label="Choose a folder of local media" onChange={event => { void selectLocalMedia(event.currentTarget.files); event.currentTarget.value = ''; }} />
      <div className="theater-remote-audio" aria-hidden="true">{liveCall.tracks.filter(track => track.kind === Track.Kind.Audio).map(track => <AttachedRemoteAudio key={track.id} track={track.track} />)}</div>
      <div className={`theater-layout theater-layout--${roomLayout}`}>
        <div className={`theater-stage-shell${expanded ? ' is-expanded' : ''}`}>
          <div
            className={`theater-stage${controlsVisible || !playbackIsPlaying ? ' controls-visible' : ''}${!selectedClip && !localMedia ? ' is-empty' : ''}${localMedia?.kind === 'image' ? ' is-still-image' : ''}`}
            ref={stageRef}
            onPointerMove={revealPlayerControls}
            onPointerLeave={() => { if (playbackIsPlaying && !panel) { if (controlsIdleTimerRef.current !== null) window.clearTimeout(controlsIdleTimerRef.current); controlsIdleTimerRef.current = null; setControlsVisible(false); } }}
            onFocusCapture={revealPlayerControls}
            onClick={revealPlayerControls}
          >
            <div className="theater-stage__ambient" aria-hidden="true" />
            {(selectedClip || localMedia?.kind === 'video') && theater.room.status === 'active' && <video
              key={localMedia?.url || selectedClip?.id}
              ref={movieRef}
              className="theater-movie"
              src={localMedia?.kind === 'video' ? localMedia.url : selectedClip ? `/assets/previews/${selectedClip.id}.mp4` : undefined}
              playsInline
              preload="metadata"
              aria-label={localMedia?.kind === 'video' ? `Local video ${localMedia.name}, relayed live to this room` : `${selectedClip?.title || 'Project preview'} clip`}
              onError={() => { setMediaError('This video could not be opened by your browser. Try another local file or project preview.'); setBuffering(false); }}
            />}
            {remoteLocalFile && sharedMovieTrack && <AttachedRemoteVideo track={sharedMovieTrack.track} className="theater-movie" muted={false} volume={volume} label="The host’s local video streamed live to the room" />}
            {localMedia?.kind === 'audio' && <div className="theater-audio-sleeve" aria-label={`Local audio file ${localMedia.name}`}><div className="theater-audio-sleeve__disc" aria-hidden="true"><span /></div><span className="create-label">A LOCAL LISTENING ROOM</span><strong>{localMedia.name}</strong><small>Relayed live to this room; the file stays on your device</small><audio ref={audioRef} src={localMedia.url} preload="metadata" onError={() => { setMediaError('This audio file could not be opened by your browser. Try another file.'); setBuffering(false); }} /></div>}
            {remoteLocalFile && remoteFileAudioTracks.length > 0 && !sharedMovieTrack && <div className="theater-local-unavailable"><span className="theater-empty-screen__mark"><Icon name="film" /></span><p className="create-eyebrow"><span />AUDIO FROM THE HOST</p><strong>Now playing together.</strong><span>The audio stays on the host’s device and is relayed live to this room.</span></div>}
            {localMedia?.kind === 'image' && <img ref={imageRef} className="theater-image" src={localMedia.url} alt={`Selected local image: ${localMedia.name}`} onLoad={() => setImageReady(true)} />}

            {(selectedClip || localMedia || remoteLocalFile) && <div className="theater-stage__meta"><span><i />{localMedia ? 'LOCAL FILE · STREAMED LIVE' : remoteLocalFile ? 'FROM THE HOST’S DEVICE · STREAMED LIVE' : 'SHARED PROJECT PREVIEW'}</span><strong>{localMedia?.name || selectedClip?.title || 'Shared local playback'}</strong></div>}
            {selectedClip && theater.playback.status === 'paused' && <button className="theater-center-play" type="button" aria-label={isHost ? 'Play the movie' : 'The movie is paused'} disabled={!isHost} onClick={() => void togglePlayback()}><span><Icon name="play" /></span></button>}
            {localMedia && hasTimeMedia && !localPlaying && <button className="theater-center-play" type="button" aria-label={isHost ? 'Play this local file on this device' : 'The local file is available on the host device'} disabled={!isHost} onClick={() => void togglePlayback()}><span><Icon name="play" /></span></button>}
            {!selectedClip && !localMedia && !remoteLocalFile && <div className="theater-empty-screen">
              <span className="theater-empty-screen__mark"><Icon name="film" /></span>
              <p className="create-eyebrow"><span />THE SCREEN IS YOURS</p>
              <h1>{isHost ? <>Choose what<br /><em>we’ll watch.</em></> : <>The host is<br /><em>setting the scene.</em></>}</h1>
              <p>{isHost ? 'Open a video, audio, or image from your device, or choose one of the included project previews.' : 'The room will show the host’s selected project preview when it is ready.'}</p>
              {isHost && <div className="theater-empty-screen__actions"><button className="theater-empty-screen__button" type="button" onClick={() => fileInputRef.current?.click()}><Icon name="film" />Choose files</button><button className="theater-empty-screen__secondary" type="button" onClick={() => folderInputRef.current?.click()}>Choose a folder</button><button className="theater-empty-screen__secondary" type="button" onClick={() => setPanel('clips')}>Project previews</button></div>}
              <span className="theater-empty-screen__count">{clips.length.toString().padStart(2, '0')} PROJECT PREVIEWS</span>
            </div>}

            {remoteLocalFile && !sharedMovieTrack && remoteFileAudioTracks.length === 0 && <div className="theater-local-unavailable"><span className="theater-empty-screen__mark"><Icon name="film" /></span><p className="create-eyebrow"><span />LOCAL FILE SELECTED</p><strong>{isHost ? 'Choose your local file again.' : 'Connecting to the host’s file…'}</strong><span>{isHost ? 'The file is not stored on the server. Select it again after refreshing this room.' : liveCall.error || 'The host’s player is relaying its audio and video directly to this room.'}</span>{isHost && <button className="theater-empty-screen__button" type="button" onClick={() => fileInputRef.current?.click()}>Choose local files</button>}</div>}

            {(selectedClip || localMedia && localMedia.kind !== 'image') && buffering && <div className="theater-buffering" role="status"><span className="create-spinner" />Loading media…</div>}
            {(selectedClip && theater.playback.status === 'paused' || localMedia && hasTimeMedia && !localPlaying || remoteLocalFile && theater.playback.status === 'paused') && <span className="theater-paused-indicator"><Icon name="pause" />Paused</span>}
            {(selectedClip || localMedia?.kind === 'video') && playbackBlocked && <button className="theater-playback-gate" type="button" onClick={() => void movieRef.current?.play().then(() => setPlaybackBlocked(false)).catch(() => setPlaybackBlocked(true))}><Icon name="play" />Tap to start playback</button>}
            {mediaError && <div className="theater-media-error" role="alert"><Icon name="film" /><p>{mediaError}</p>{isHost && <button type="button" onClick={() => localMedia ? fileInputRef.current?.click() : selectedClip && void chooseProjectClip(selectedClip.id)}>Choose another file</button>}</div>}

            {theater.reactions.length > 0 && <div className="theater-reaction-float" aria-live="polite" aria-label="Recent room reactions">{theater.reactions.slice(-6).map(reaction => <span key={reaction.id} title={reaction.displayName}>{reaction.emoji}</span>)}</div>}

            {(roomLayout === 'floating' || roomLayout === 'theater' && media.cameraEnabled) && <div className={`theater-self-preview${media.cameraEnabled ? '' : ' is-camera-off'}`}>
              {media.cameraEnabled ? <video ref={media.videoRef} autoPlay muted playsInline aria-label="Your private local camera preview" /> : <span className="theater-self-preview__initials">{initials(theater.participant.displayName)}</span>}
              <span><i />{theater.participant.displayName} <small>{media.cameraEnabled ? 'LOCAL PREVIEW' : 'CAMERA OFF'}</small></span>
            </div>}

            <div className="theater-playback-controls" aria-label="Movie playback controls">
              {hasTimeMedia && <div className="theater-timeline-wrap">
                <div className="theater-timeline__times"><span>{formatTime(scrubValue ?? currentTime)}</span><span>{duration ? formatTime(duration) : '--:--'}</span></div>
                <div className="theater-timeline" style={{ '--played': `${progress}%` } as CSSProperties}>
                  <div className="theater-timeline__buffer" />
                  <input aria-label="Movie timeline" type="range" min="0" max={duration || 1} step="0.1" value={scrubValue ?? currentTime} disabled={!hasTimeMedia || !isHost || !duration} onChange={event => setScrubValue(Number(event.currentTarget.value))} onPointerUp={event => void commitSeek(Number(event.currentTarget.value))} onKeyUp={event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) void commitSeek(Number(event.currentTarget.value)); }} />
                </div>
              </div>}
              <div className="theater-playback-controls__row">
                <div className="theater-playback-controls__left">
                  <button className="theater-player-button is-primary" type="button" aria-label={playbackIsPlaying ? 'Pause the movie' : 'Play the movie'} disabled={!isHost || !hasTimeMedia} onClick={() => void togglePlayback()}><Icon name={playbackIsPlaying ? 'pause' : 'play'} /></button>
                  {isHost && localPlaylist.length > 1 && <><button className="theater-player-button" type="button" aria-label="Previous item in folder" title="Previous item" disabled={playlistIndex <= 0} onClick={() => void movePlaylist(-1)}>‹</button><span className="theater-player-status">{String(playlistIndex + 1).padStart(2, '0')} / {String(localPlaylist.length).padStart(2, '0')}</span><button className="theater-player-button" type="button" aria-label="Next item in folder" title="Next item" disabled={playlistIndex >= localPlaylist.length - 1} onClick={() => void movePlaylist(1)}>›</button></>}
                  <button className="theater-player-button" type="button" aria-label={volume > 0 ? 'Mute movie audio' : 'Unmute movie audio'} onClick={() => setVolume(volume > 0 ? 0 : 0.8)}><Icon name={volume > 0 ? 'volume' : 'volume-off'} /></button>
                  {hasTimeMedia && <label className="theater-volume"><span className="sr-only">Movie volume</span><input type="range" min="0" max="1" step="0.02" value={volume} onChange={event => setVolume(Number(event.currentTarget.value))} /></label>}
                  <span className="theater-player-status">{localMedia ? 'LOCAL · THIS DEVICE ONLY' : selectedClip ? isHost ? 'HOST CONTROLS' : 'HOST IS PLAYING' : remoteLocalFile ? 'LOCAL FILE ON HOST DEVICE' : 'NO MEDIA SELECTED'}</span>
                </div>
                <div className="theater-playback-controls__room">
                  <span className={`theater-room-status${connection === 'reconnecting' || liveCall.status === 'reconnecting' ? ' is-reconnecting' : ''}`} role="status" aria-label={`Room ${connection}; call ${liveCall.status}`} title={`Room ${connection} · call ${liveCall.status}`}><i />{connection === 'reconnecting' || liveCall.status === 'reconnecting' ? <span className="theater-connection__spinner" /> : null}</span>
                  <div className="theater-dock" role="toolbar" aria-label="Room controls">
                    {isHost && <button type="button" className={`theater-dock__control${panel === 'clips' ? ' is-active' : ''}`} onClick={() => setPanel(panel === 'clips' ? null : 'clips')} aria-label="Choose media or project preview" title="Media and previews"><Icon name="film" /></button>}
                    <button type="button" className={`theater-dock__control${media.microphoneEnabled ? ' is-active' : ''}`} title={media.microphoneEnabled ? 'Stop local microphone preview' : 'Test local microphone'} aria-label={media.microphoneEnabled ? 'Stop local microphone preview' : 'Test local microphone'} onClick={() => void media.toggleMicrophone()}><Icon name={media.microphoneEnabled ? 'mic' : 'mic-off'} /></button>
                    <button type="button" className={`theater-dock__control${media.cameraEnabled ? ' is-active' : ''}`} title={media.cameraEnabled ? 'Turn off local camera preview' : 'Preview local camera'} aria-label={media.cameraEnabled ? 'Turn off local camera preview' : 'Preview local camera'} onClick={() => media.cameraEnabled ? media.stopCamera() : void media.startCamera()}><Icon name={media.cameraEnabled ? 'camera' : 'camera-off'} /></button>
                    <button type="button" className={`theater-dock__control${panel === 'settings' ? ' is-active' : ''}`} aria-label="Open device settings" title="Device settings" onClick={() => setPanel(panel === 'settings' ? null : 'settings')}><Icon name="settings" /></button>
                    <button type="button" className={`theater-dock__control${panel === 'chat' ? ' is-active' : ''}`} aria-label="Open room chat" title="Chat" onClick={() => setPanel(panel === 'chat' ? null : 'chat')}><Icon name="message" />{theater.messages.length > 0 && <i>{Math.min(theater.messages.length, 99)}</i>}</button>
                    <button type="button" className={`theater-dock__control${panel === 'people' ? ' is-active' : ''}`} aria-label={`Open audience panel, ${theater.participants.length} participants`} title="Audience" onClick={() => setPanel(panel === 'people' ? null : 'people')}><Icon name="users" /></button>
                    <button type="button" className={`theater-dock__control${panel === 'layout' ? ' is-active' : ''}`} aria-label="Choose meeting layout" title="Layout" onClick={() => setPanel(panel === 'layout' ? null : 'layout')}><Icon name="screen" /></button>
                    <button type="button" className={`theater-dock__control${panel === 'invite' ? ' is-active' : ''}`} aria-label="Invite people to the room" title="Invite" onClick={() => setPanel(panel === 'invite' ? null : 'invite')}><Icon name="share" /></button>
                    {isHost && theater.room.requiresApproval && <button type="button" className={`theater-dock__control${panel === 'waiting' ? ' is-active' : ''}`} aria-label={`${theater.pendingRequests?.length ?? 0} guest requests waiting`} title="Guest requests" onClick={() => setPanel(panel === 'waiting' ? null : 'waiting')}><Icon name="ticket" />{(theater.pendingRequests?.length ?? 0) > 0 && <i>{theater.pendingRequests?.length ?? 0}</i>}</button>}
                    <button type="button" className={`theater-dock__control${panel === 'room-settings' ? ' is-active' : ''}`} aria-label="Open room settings" title="Room settings" onClick={() => setPanel(panel === 'room-settings' ? null : 'room-settings')}><Icon name="ticket" /></button>
                    <button type="button" className="theater-dock__control theater-dock__leave" onClick={() => setConfirmAction('leave')} aria-label="Leave room" title="Leave room"><Icon name="arrow" /></button>
                  </div>
                </div>
                <div className="theater-playback-controls__right">
                  <button className="theater-player-button" type="button" aria-label={expanded ? 'Exit browser full screen' : 'Enter browser full screen'} title={expanded ? 'Exit full screen' : 'Full screen'} onClick={() => void toggleFullscreen()}><Icon name="expand" /></button>
                </div>
              </div>
            </div>
          </div>

          {media.cameraError && <p className="theater-inline-error" role="status">{media.cameraError}</p>}
          {media.microphoneError && <p className="theater-inline-error" role="status">{media.microphoneError}</p>}
        </div>

        {(roomLayout === 'sidebar' || roomLayout === 'meeting') && <aside className={`theater-call-rail theater-call-rail--${roomLayout}`} aria-label="People in the room">
          <div className="theater-call-rail__heading"><span className="create-label">IN THIS SCREENING</span><strong>{theater.participants.length} {theater.participants.length === 1 ? 'person' : 'people'}</strong></div>
          {theater.participants.map(person => <article className={`theater-call-tile${person.id === theater.participant.id ? ' is-self' : ''}`} key={person.id}>
            {person.id === theater.participant.id && media.cameraEnabled ? <video ref={media.videoRef} autoPlay muted playsInline aria-label="Your camera in the live room" /> : cameraTrackFor(person.id) ? <AttachedRemoteVideo track={cameraTrackFor(person.id)!.track} className="theater-call-tile__video" muted label={`${person.displayName} on camera`} /> : <span className="theater-call-tile__avatar">{initials(person.displayName)}</span>}
            <span className="theater-call-tile__name">{person.displayName}{person.id === theater.participant.id && <small>YOU</small>}</span>
            <span className="theater-call-tile__devices">{person.id === theater.participant.id ? liveCall.status === 'connected' ? 'YOU · LIVE' : 'YOU · LOCAL PREVIEW' : cameraTrackFor(person.id) ? 'CAMERA · LIVE' : 'CAMERA · OFF'}</span>
          </article>)}
          {liveCall.status === 'unavailable' && <p role="status">{liveCall.error || 'LiveKit is not configured for this room.'}</p>}
          {liveCall.status === 'connecting' && <p role="status">Connecting the room call…</p>}
        </aside>}

        <aside className={`theater-panel${panel ? ' is-open' : ''}`} aria-label={panel ? `${panel} panel` : undefined} aria-hidden={!panel} inert={!panel}>
          <div className="theater-panel__head"><div><span className="create-label">{panel === 'chat' ? 'THE CONVERSATION' : panel === 'people' ? 'IN THE ROOM' : panel === 'clips' ? 'THE PROJECT LIBRARY' : panel === 'settings' ? 'YOUR DEVICES' : panel === 'waiting' ? 'AT THE DOOR' : panel === 'room-settings' ? 'ROOM SETTINGS' : panel === 'layout' ? 'MEETING VIEW' : panel === 'invite' ? 'BRING YOUR PEOPLE' : 'ROOM DETAILS'}</span><h2>{panel === 'chat' ? 'A little company.' : panel === 'people' ? 'The audience.' : panel === 'clips' ? 'Pick a preview.' : panel === 'settings' ? 'Local setup.' : panel === 'waiting' ? 'Welcome them in.' : panel === 'room-settings' ? 'Set the room.' : panel === 'layout' ? 'Choose your view.' : panel === 'invite' ? 'Save them a seat.' : 'Your screening.'}</h2></div><button type="button" aria-label="Close panel" onClick={() => { setPanel(null); setStickerPickerOpen(false); }}><Icon name="close" /></button></div>

          {panel === 'chat' && <>
            <div className="theater-chat-list" aria-live="polite">{theater.messages.length ? theater.messages.map(message => <ChatMessage key={message.id} message={message} own={message.participantId === theater.participant.id} />) : <div className="theater-panel-empty"><span className="theater-panel-empty__mark">✳</span><strong>The first line is yours.</strong><p>Chat is shared with everyone in this room.</p></div>}<div ref={chatEndRef} /></div>
            {stickerPickerOpen && <div className="theater-sticker-tray" aria-label="Send stickers and reactions"><span>Stickers</span>{stickers.map(emoji => <button type="button" key={`sticker-${emoji}`} aria-label={`Send ${emoji} sticker`} onClick={() => void sendSticker(emoji)}>{emoji}</button>)}<span>Reactions</span>{reactions.map(emoji => <button type="button" key={`reaction-${emoji}`} aria-label={`Send ${emoji} reaction`} onClick={() => void sendAction({ type: 'reaction', emoji })}>{emoji}</button>)}</div>}
            <form className="theater-chat-composer" onSubmit={sendChat}><textarea aria-label="Write a room message" placeholder="Say something…" maxLength={500} value={chatText} onChange={event => setChatText(event.currentTarget.value)} onKeyDown={onChatKeyDown} rows={2} /><button type="submit" disabled={sending || !chatText.trim()} aria-label="Send message"><Icon name="arrow" /></button><div className="theater-chat-composer__tools"><button type="button" className={stickerPickerOpen ? 'is-active' : ''} onClick={() => setStickerPickerOpen(open => !open)} aria-expanded={stickerPickerOpen}>Sticker</button><span className="theater-gif-unavailable" title="GIF search needs a media provider, which is not connected yet">GIFs unavailable</span></div><small>ENTER TO SEND · SHIFT + ENTER FOR A NEW LINE</small></form>
          </>}

          {panel === 'people' && <div className="theater-panel__content">
            <div className="theater-audience-summary"><strong>{theater.participants.length.toString().padStart(2, '0')}</strong><span>people in the room<br />presence updates as people check in</span></div>
            <ul className="theater-audience-list">{theater.participants.map(person => {
              const isSelf = person.id === theater.participant.id;
              const hasCamera = isSelf ? media.cameraEnabled : Boolean(cameraTrackFor(person.id));
              const hasMicrophone = isSelf ? media.microphoneEnabled : liveCall.tracks.some(track => track.identity === person.id && track.source === Track.Source.Microphone);
              return <li key={person.id}><span className={`theater-avatar${person.role === 'host' ? ' is-host' : ''}`}>{initials(person.displayName)}</span><span><strong>{person.displayName}{isSelf && <small>YOU</small>}</strong><em>{person.role === 'host' ? 'Host' : 'Guest'} · camera {hasCamera ? 'live' : 'off'} · mic {hasMicrophone ? 'live' : 'off'}</em></span><div className="theater-audience-list__actions"><i className="theater-audience-list__status" title="Recently active" />{isHost && !isSelf && <button type="button" disabled title="Remote moderation is not enabled yet">Mute</button>}</div></li>;
            })}</ul>
            <div className="theater-provider-note"><Icon name="signal" /><p><strong>{liveCall.status === 'connected' ? 'Live call connected.' : liveCall.status === 'connecting' ? 'Connecting live call…' : 'Room presence is live.'}</strong> {liveCall.status === 'connected' ? 'Camera and microphone tracks are being shared with this room.' : liveCall.error || 'Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in the server environment to enable calls.'}</p></div>
          </div>}

          {panel === 'waiting' && isHost && <div className="theater-panel__content theater-admission-list">
            <p className="theater-panel-intro">Guests who need approval stay outside the screening until you let them in.</p>
            {theater.pendingRequests?.length ? theater.pendingRequests.map(request => <article className="theater-admission-request" key={request.participantId}>
              <span className="theater-avatar">{initials(request.displayName)}</span>
              <div><strong>{request.displayName}</strong><small>Asked at {relativeClock(request.requestedAt)}</small></div>
              <div className="theater-admission-request__actions"><button type="button" onClick={() => void handleAdmission(request.participantId, request.displayName, 'reject')} disabled={Boolean(admissionBusy)}>Decline</button><button type="button" onClick={() => void handleAdmission(request.participantId, request.displayName, 'admit')} disabled={Boolean(admissionBusy)}>{admissionBusy === request.participantId ? '…' : 'Let in'}</button></div>
            </article>) : <div className="theater-panel-empty"><span className="theater-panel-empty__mark">✳</span><strong>No one’s waiting.</strong><p>New guest requests will appear here.</p></div>}
          </div>}

          {panel === 'clips' && <div className="theater-panel__content theater-clip-list"><p className="theater-panel-intro">Select files or a folder. The host’s player sends its live audio and video tracks to the room; the files themselves are never uploaded.</p>{isHost && <><button type="button" className="theater-local-file-button" onClick={() => fileInputRef.current?.click()}><Icon name="film" /><span><strong>Choose local files</strong><small>Video, audio, or images</small></span><Icon name="arrow" /></button><button type="button" className="theater-local-file-button" onClick={() => folderInputRef.current?.click()}><Icon name="film" /><span><strong>Choose a folder</strong><small>Queue supported media in name order</small></span><Icon name="arrow" /></button>{localPlaylist.length > 0 && <div className="theater-provider-note theater-provider-note--text"><p><strong>{localPlaylist.length} local {localPlaylist.length === 1 ? 'file' : 'files'} in the queue.</strong> Playback advances to the next item when each file ends.</p></div>}</>}{clips.map((clip, index) => <button type="button" key={clip.id} className={selectedClip?.id === clip.id ? 'is-selected' : ''} onClick={() => void chooseProjectClip(clip.id)} disabled={!isHost}><span className="theater-clip-list__number">0{index + 1}</span><span><strong>{clip.title}</strong><small>{clip.note}</small></span><Icon name={selectedClip?.id === clip.id ? 'check' : 'play'} /></button>)}</div>}

          {panel === 'settings' && <div className="theater-panel__content theater-device-settings">
            <p className="theater-panel-intro">Camera and microphone tracks are published to the room when enabled. Device permissions stay under your control.</p>
            <label><span>Camera</span><select value={media.cameraDeviceId} onChange={event => void media.startCamera(event.currentTarget.value)} disabled={!media.cameras.length}><option value="">Default camera</option>{media.cameras.map((device, index) => <option key={device.deviceId || `camera-${index}`} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}</select></label>
            <label><span>Microphone</span><select value={media.microphoneDeviceId} onChange={event => void media.startMicrophone(event.currentTarget.value)} disabled={!media.microphones.length}><option value="">Default microphone</option>{media.microphones.map((device, index) => <option key={device.deviceId || `mic-${index}`} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select></label>
            {media.microphoneEnabled && <div className="theater-mic-meter" aria-label="Local microphone input level"><span style={{ transform: `scaleX(${Math.max(.04, media.inputLevel)})` }} /></div>}
            <div className="theater-speaker-test"><div><strong>Speaker output</strong><small>{media.canSelectSpeaker ? media.speakerDevice?.label || 'System default output' : 'Use your system sound settings in this browser'}</small></div>{media.canSelectSpeaker && <button type="button" onClick={async () => { if (await media.chooseSpeaker()) await media.testSpeaker(); }}>Choose & test</button>}</div>
            {media.speakerError && <p className="theater-device-settings__note" role="status">{media.speakerError}</p>}
            {liveCall.status === 'unavailable' && <p className="theater-device-settings__note" role="status">{liveCall.error || 'Configure the LiveKit server settings to connect calls.'}</p>}
            <p className="theater-device-settings__note">The speaker test routes its tone to your chosen output. Call and movie audio use the active browser output.</p>
          </div>}

          {panel === 'info' && <div className="theater-panel__content theater-room-info">
            <dl><div><dt>ROOM</dt><dd>{theater.room.name}</dd></div><div><dt>ROOM CODE</dt><dd>{theater.room.roomCode}</dd></div><div><dt>PRIVACY</dt><dd>Private invitation</dd></div><div><dt>SEATS</dt><dd>{theater.participants.length} / {theater.room.maxParticipants}</dd></div><div><dt>PLAYBACK</dt><dd>Shared through this project’s room server</dd></div></dl>
            <button type="button" className="theater-copy-button" onClick={() => setPanel('invite')}><Icon name="share" />Invite people</button>
            <p className="theater-provider-note theater-provider-note--text">Chat and playback controls use the room API. Camera, microphone, and host-selected files use LiveKit WebRTC when server credentials are configured. Local files are never stored by the room server.</p>
            {isHost && <button type="button" className="theater-end-button" onClick={() => setConfirmAction('end')}>End screening for everyone <Icon name="arrow" /></button>}
          </div>}

          {panel === 'room-settings' && <div className="theater-panel__content theater-device-settings">
            {isHost ? <>
              <p className="theater-panel-intro">These settings apply to new arrivals right away. Privacy remains invitation-only in this build.</p>
              <label><span>Room privacy</span><select value="private" disabled><option value="private">Private invitation</option></select></label>
              <label><span>Participant limit</span><select value={theater.room.maxParticipants} disabled={settingsSaving} onChange={event => void saveRoomSettings({ maxParticipants: Number(event.currentTarget.value) })}>{[2, 4, 6, 8, 10].map(limit => <option key={limit} value={limit}>{limit} seats</option>)}</select></label>
              <label className="theater-settings-toggle"><span><strong>Allow room-code entry</strong><small>Guests can join with the code as well as the invite link.</small></span><input type="checkbox" checked={theater.room.allowCodeJoin} disabled={settingsSaving} onChange={event => void saveRoomSettings({ allowCodeJoin: event.currentTarget.checked })} /></label>
              <label className="theater-settings-toggle"><span><strong>Approve guests first</strong><small>New guests wait until you let them in.</small></span><input type="checkbox" checked={theater.room.requiresApproval} disabled={settingsSaving} onChange={event => void saveRoomSettings({ requiresApproval: event.currentTarget.checked })} /></label>
              {settingsSaving && <span className="theater-device-settings__note" role="status">Saving room settings…</span>}
            </> : <div className="theater-panel-empty"><span className="theater-panel-empty__mark"><Icon name="lock" /></span><strong>Host managed</strong><p>Only the host can change access, guest approval, or the room capacity.</p></div>}
          </div>}

          {panel === 'layout' && <div className="theater-panel__content theater-layout-options">
            <p className="theater-panel-intro">Change how the screen and room presence fit together on this device.</p>
            <div className={`theater-layout-preview theater-layout-preview--${roomLayout}`} aria-label={`Preview of ${roomLayout} layout`}>
              <div className={`theater-layout-preview__canvas theater-layout-preview__canvas--${roomLayout}`} aria-hidden="true">
                <div className="theater-layout-preview__film"><Icon name="film" /><span>THE FILM</span></div>
                <div className="theater-layout-preview__guests"><i>F2</i><i>+</i><i>+</i><i>+</i></div>
                {roomLayout === 'floating' && <span className="theater-layout-preview__floating">YOU</span>}
              </div>
              <div className="theater-layout-preview__caption"><span>LAYOUT PREVIEW</span><strong>{roomLayout === 'theater' ? 'The film, uninterrupted' : roomLayout === 'sidebar' ? 'Film with a compact audience rail' : roomLayout === 'floating' ? 'A floating local camera preview' : 'Full-screen film with a floating room rail'}</strong></div>
            </div>
            {([
              ['theater', 'Theater', 'Keep the film at the centre.'],
              ['sidebar', 'Sidebar', 'Keep room presence beside the film.'],
              ['floating', 'Floating', 'Pin your local camera preview over the film.'],
              ['meeting', 'Meeting view', 'Keep the film full-screen with the room floating above it.'],
            ] as const).map(([value, title, description]) => <button type="button" key={value} className={roomLayout === value ? 'is-selected' : ''} onClick={() => { setRoomLayout(value); setPanel(null); }}><span className={`theater-layout-thumb theater-layout-thumb--${value}`} aria-hidden="true"><i /><i /><i /></span><span><strong>{title}</strong><small>{description}</small></span>{roomLayout === value && <Icon name="check" />}</button>)}
            <p className="theater-provider-note theater-provider-note--text">{liveCall.status === 'connected' ? 'The room is carrying live camera and microphone tracks.' : liveCall.error || 'Connect LiveKit in the server environment to carry camera and microphone tracks.'}</p>
          </div>}

          {panel === 'invite' && <div className="theater-panel__content theater-room-info theater-invite-panel">
            <p className="theater-panel-intro">Send the private invitation or share the room code with someone you know.</p>
            <dl><div><dt>ROOM CODE</dt><dd>{theater.room.roomCode}</dd></div><div><dt>ACCESS</dt><dd>{theater.room.allowCodeJoin ? 'Invite link or room code' : 'Private invite link only'}</dd></div></dl>
            <button type="button" className="theater-copy-button" onClick={() => void copyRoomInvite()}><Icon name={copied ? 'check' : 'copy'} />{copied ? 'Invite link copied' : 'Copy invite link'}</button>
            {theater.room.allowCodeJoin && <button type="button" className="theater-copy-button theater-copy-button--quiet" onClick={() => void copyRoomCode()}><Icon name={copied ? 'check' : 'copy'} />{copied ? 'Copied' : 'Copy room code'}</button>}
          </div>}
        </aside>
      </div>

      {hostIsAway && !hostWaiting && <aside className="theater-host-away" role="status"><span className="theater-host-away__dot" /><div><strong>The host has stepped out.</strong><small>You can wait here or leave the screening.</small></div><button type="button" onClick={() => setHostWaiting(true)}>Wait</button><button type="button" className="theater-host-away__leave" onClick={() => setConfirmAction('leave')}>Leave room</button></aside>}
      {hostIsAway && hostWaiting && <div className="theater-host-waiting" role="status"><span className="theater-connection__spinner" />Waiting for the host to return <button type="button" onClick={() => setHostWaiting(false)}>Options</button></div>}

      {confirmAction && <div className="theater-confirm-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setConfirmAction(null); }}><section className="theater-confirm" role="dialog" aria-modal="true" aria-labelledby="theater-confirm-title"><span className="create-label">{confirmAction === 'end' ? 'CLOSE THE SCREENING' : 'STEP AWAY'}</span><h2 id="theater-confirm-title">{confirmAction === 'end' ? <>End this<br /><em>screening?</em></> : <>Leave the<br /><em>room?</em></>}</h2><p>{confirmAction === 'end' ? 'Everyone in the room will be taken to the closing screen.' : isHost ? 'The room will stay open. Guests can wait while you are away.' : 'You can use the invitation to return while the room is still open.'}</p><div className="theater-confirm__actions"><button type="button" onClick={() => setConfirmAction(null)}>Keep watching</button>{confirmAction === 'leave' && isHost && <button type="button" className="is-danger" onClick={() => void leaveRoom(true)}>End for everyone</button>}<button type="button" className="is-primary" onClick={() => void leaveRoom(confirmAction === 'end')}>{confirmAction === 'end' ? 'End screening' : 'Leave room'}</button></div></section></div>}

      {actionError && <p className="theater-action-error" role="status">{actionError}<button type="button" aria-label="Dismiss message" onClick={() => setActionError('')}><Icon name="close" /></button></p>}
      <audio ref={media.speakerAudioRef} className="lobby-audio-test" aria-hidden="true" />
      {theater.room.status === 'ended' && <div className="theater-ended"><div><span className="create-eyebrow"><span />SCREENING COMPLETE</span><h2>The last frame<br /><em>has passed.</em></h2><p>The host ended this screening.</p><button type="button" onClick={onHome}>Return to Flick2gether <Icon name="arrow" /></button></div></div>}
    </section>
  );
}

function ChatMessage({ message, own }: { message: RoomMessage; own: boolean }) {
  return <article className={`theater-chat-message${own ? ' is-own' : ''}`}><span className="theater-chat-message__avatar">{initials(message.displayName)}</span><div><header><strong>{message.displayName}</strong><time dateTime={message.createdAt}>{relativeClock(message.createdAt)}</time></header><p>{message.text}</p></div></article>;
}
