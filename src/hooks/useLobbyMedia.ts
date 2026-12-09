import { useCallback, useEffect, useRef, useState } from 'react';
import { getPreferredDevice, savePreferredDevice } from '../services/preferences';

type MediaDevicesWithOutput = MediaDevices & {
  selectAudioOutput?: (options?: { deviceId?: string }) => Promise<MediaDeviceInfo>;
};

type AudioElementWithSink = HTMLAudioElement & {
  setSinkId?: (deviceId: string) => Promise<void>;
};

type DeviceLists = {
  cameras: MediaDeviceInfo[];
  microphones: MediaDeviceInfo[];
  speakers: MediaDeviceInfo[];
};

function mediaError(error: unknown, device: 'camera' | 'microphone') {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return `Allow ${device === 'camera' ? 'camera' : 'microphone'} access in your browser settings to use it here.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No compatible ${device} was found. Check the device and try again.`;
  if (name === 'NotReadableError' || name === 'AbortError') return `The ${device} may be in use by another app. Close it there and try again.`;
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser does not support camera and microphone access.';
  return `The ${device} could not be started. Try another device or check browser permissions.`;
}

export function useLobbyMedia() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const meterContextRef = useRef<AudioContext | null>(null);
  const cameraRequestRef = useRef(0);
  const microphoneRequestRef = useRef(0);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'requesting' | 'ready'>('idle');
  const [microphoneStatus, setMicrophoneStatus] = useState<'idle' | 'requesting' | 'ready'>('idle');
  const [cameraError, setCameraError] = useState('');
  const [microphoneError, setMicrophoneError] = useState('');
  const [speakerError, setSpeakerError] = useState('');
  const [deviceLists, setDeviceLists] = useState<DeviceLists>({ cameras: [], microphones: [], speakers: [] });
  const [cameraDeviceId, setCameraDeviceId] = useState(() => getPreferredDevice('camera'));
  const [microphoneDeviceId, setMicrophoneDeviceId] = useState(() => getPreferredDevice('microphone'));
  const [speakerDevice, setSpeakerDevice] = useState<MediaDeviceInfo | null>(null);
  const [inputLevel, setInputLevel] = useState(0);
  const speakerAudioRef = useRef<AudioElementWithSink | null>(null);
  const canSelectSpeaker = typeof navigator !== 'undefined'
    && typeof (navigator.mediaDevices as MediaDevicesWithOutput | undefined)?.selectAudioOutput === 'function'
    && typeof HTMLMediaElement !== 'undefined'
    && typeof (HTMLMediaElement.prototype as AudioElementWithSink).setSinkId === 'function';

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setDeviceLists({
        cameras: devices.filter(device => device.kind === 'videoinput'),
        microphones: devices.filter(device => device.kind === 'audioinput'),
        speakers: devices.filter(device => device.kind === 'audiooutput'),
      });
    } catch {
      setSpeakerError('Device names are unavailable in this browser.');
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices) return undefined;
    const onDeviceChange = () => { void refreshDevices(); };
    mediaDevices.addEventListener?.('devicechange', onDeviceChange);
    return () => mediaDevices.removeEventListener?.('devicechange', onDeviceChange);
  }, [refreshDevices]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = cameraStream;
    if (cameraStream) void video.play().catch(() => undefined);
    return () => { video.srcObject = null; };
  }, [cameraStream]);

  const startCamera = useCallback(async (deviceId = cameraDeviceId) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser does not support camera access.');
      return false;
    }
    const requestId = ++cameraRequestRef.current;
    setCameraStatus('requesting');
    setCameraError('');
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
    setCameraStream(null);
    setCameraEnabled(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' },
      });
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }
      const track = stream.getVideoTracks()[0];
      track.addEventListener('ended', () => {
        if (cameraStreamRef.current === stream) {
          cameraStreamRef.current = null;
          setCameraStream(null);
          setCameraEnabled(false);
          setCameraStatus('idle');
          setCameraError('The camera disconnected. Choose another camera or try again.');
        }
      }, { once: true });
      cameraStreamRef.current = stream;
      setCameraStream(stream);
      const selectedDeviceId = track.getSettings().deviceId || deviceId;
      setCameraDeviceId(selectedDeviceId);
      if (selectedDeviceId) savePreferredDevice('camera', selectedDeviceId);
      setCameraEnabled(true);
      setCameraStatus('ready');
      await refreshDevices();
      return true;
    } catch (error) {
      if (requestId === cameraRequestRef.current) {
        setCameraStatus('idle');
        setCameraError(mediaError(error, 'camera'));
      }
      return false;
    }
  }, [cameraDeviceId, refreshDevices]);

  const stopCamera = useCallback(() => {
    cameraRequestRef.current += 1;
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
    setCameraStream(null);
    setCameraEnabled(false);
    setCameraStatus('idle');
  }, []);

  const chooseCameraDevice = useCallback((deviceId: string) => {
    setCameraDeviceId(deviceId);
    savePreferredDevice('camera', deviceId);
  }, []);

  const startMicrophone = useCallback(async (deviceId = microphoneDeviceId) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicrophoneError('This browser does not support microphone access.');
      return false;
    }
    const requestId = ++microphoneRequestRef.current;
    setMicrophoneStatus('requesting');
    setMicrophoneError('');
    microphoneStreamRef.current?.getTracks().forEach(track => track.stop());
    microphoneStreamRef.current = null;
    setMicrophoneStream(null);
    setMicrophoneEnabled(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: deviceId ? { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true } : { echoCancellation: true, noiseSuppression: true },
      });
      if (requestId !== microphoneRequestRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }
      const track = stream.getAudioTracks()[0];
      track.addEventListener('ended', () => {
        if (microphoneStreamRef.current === stream) {
          microphoneStreamRef.current = null;
          setMicrophoneStream(null);
          setMicrophoneEnabled(false);
          setMicrophoneStatus('idle');
          setMicrophoneError('The microphone disconnected. Choose another input or try again.');
        }
      }, { once: true });
      microphoneStreamRef.current = stream;
      setMicrophoneStream(stream);
      const selectedDeviceId = track.getSettings().deviceId || deviceId;
      setMicrophoneDeviceId(selectedDeviceId);
      if (selectedDeviceId) savePreferredDevice('microphone', selectedDeviceId);
      setMicrophoneEnabled(true);
      setMicrophoneStatus('ready');
      await refreshDevices();
      return true;
    } catch (error) {
      if (requestId === microphoneRequestRef.current) {
        setMicrophoneStatus('idle');
        setMicrophoneError(mediaError(error, 'microphone'));
      }
      return false;
    }
  }, [microphoneDeviceId, refreshDevices]);

  const stopMicrophone = useCallback(() => {
    microphoneRequestRef.current += 1;
    microphoneStreamRef.current?.getTracks().forEach(track => track.stop());
    microphoneStreamRef.current = null;
    setMicrophoneStream(null);
    setMicrophoneEnabled(false);
    setMicrophoneStatus('idle');
  }, []);

  const chooseMicrophoneDevice = useCallback((deviceId: string) => {
    setMicrophoneDeviceId(deviceId);
    savePreferredDevice('microphone', deviceId);
  }, []);

  const toggleMicrophone = useCallback(async () => {
    if (!microphoneStreamRef.current) return startMicrophone();
    const next = !microphoneEnabled;
    microphoneStreamRef.current.getAudioTracks().forEach(track => { track.enabled = next; });
    setMicrophoneEnabled(next);
    return true;
  }, [microphoneEnabled, startMicrophone]);

  useEffect(() => {
    if (!microphoneStream || !microphoneEnabled) {
      setInputLevel(0);
      return undefined;
    }
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return undefined;
    const context = new AudioContextConstructor();
    meterContextRef.current = context;
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    const source = context.createMediaStreamSource(microphoneStream);
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let lastUpdate = 0;
    const measure = (now: number) => {
      analyser.getByteTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) {
        const value = (sample - 128) / 128;
        energy += value * value;
      }
      if (now - lastUpdate > 70) {
        setInputLevel(Math.min(1, Math.sqrt(energy / samples.length) * 5.2));
        lastUpdate = now;
      }
      meterFrameRef.current = requestAnimationFrame(measure);
    };
    void context.resume().catch(() => undefined);
    meterFrameRef.current = requestAnimationFrame(measure);
    return () => {
      if (meterFrameRef.current !== null) cancelAnimationFrame(meterFrameRef.current);
      meterFrameRef.current = null;
      source.disconnect();
      analyser.disconnect();
      if (context.state !== 'closed') void context.close();
      if (meterContextRef.current === context) meterContextRef.current = null;
      setInputLevel(0);
    };
  }, [microphoneEnabled, microphoneStream]);

  const chooseSpeaker = useCallback(async () => {
    const mediaDevices = navigator.mediaDevices as MediaDevicesWithOutput | undefined;
    const audioElement = speakerAudioRef.current;
    if (!mediaDevices?.selectAudioOutput || !audioElement?.setSinkId) {
      setSpeakerError('Speaker selection is not supported by this browser. Use your system sound settings.');
      return false;
    }
    setSpeakerError('');
    try {
      const preferredSpeaker = getPreferredDevice('speaker');
      const device = await mediaDevices.selectAudioOutput(speakerDevice ? { deviceId: speakerDevice.deviceId } : preferredSpeaker ? { deviceId: preferredSpeaker } : undefined);
      await audioElement.setSinkId(device.deviceId);
      setSpeakerDevice(device);
      savePreferredDevice('speaker', device.deviceId);
      await refreshDevices();
      return true;
    } catch (error) {
      setSpeakerError(error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Speaker access was not allowed. You can still use your system’s default output.'
        : 'The speaker could not be selected. Your system’s default output is still active.');
      return false;
    }
  }, [refreshDevices, speakerDevice]);

  const testSpeaker = useCallback(async () => {
    const audioElement = speakerAudioRef.current;
    if (!speakerDevice || !audioElement) return;
    const context = new AudioContext();
    const destination = context.createMediaStreamDestination();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.26);
    oscillator.connect(gain).connect(destination);
    audioElement.srcObject = destination.stream;
    try {
      await audioElement.play();
      await context.resume();
      oscillator.start();
      oscillator.stop(context.currentTime + 0.27);
      oscillator.addEventListener('ended', () => {
        audioElement.pause();
        audioElement.srcObject = null;
        destination.stream.getTracks().forEach(track => track.stop());
        void context.close();
      }, { once: true });
    } catch {
      audioElement.srcObject = null;
      destination.stream.getTracks().forEach(track => track.stop());
      if (context.state !== 'closed') void context.close();
      setSpeakerError('The speaker test could not play. Check your browser audio permissions.');
    }
  }, [speakerDevice]);

  useEffect(() => () => {
    cameraRequestRef.current += 1;
    microphoneRequestRef.current += 1;
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    microphoneStreamRef.current?.getTracks().forEach(track => track.stop());
    if (meterFrameRef.current !== null) cancelAnimationFrame(meterFrameRef.current);
    if (meterContextRef.current && meterContextRef.current.state !== 'closed') void meterContextRef.current.close();
    if (speakerAudioRef.current) {
      speakerAudioRef.current.pause();
      speakerAudioRef.current.srcObject = null;
    }
  }, []);

  return {
    videoRef,
    speakerAudioRef,
    cameraStream,
    microphoneStream,
    cameraEnabled,
    microphoneEnabled,
    cameraStatus,
    microphoneStatus,
    cameraError,
    microphoneError,
    speakerError,
    cameras: deviceLists.cameras,
    microphones: deviceLists.microphones,
    speakers: deviceLists.speakers,
    cameraDeviceId,
    microphoneDeviceId,
    speakerDevice,
    canSelectSpeaker,
    inputLevel,
    startCamera,
    stopCamera,
    chooseCameraDevice,
    startMicrophone,
    stopMicrophone,
    chooseMicrophoneDevice,
    toggleMicrophone,
    chooseSpeaker,
    testSpeaker,
  };
}
