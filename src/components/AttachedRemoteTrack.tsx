import { useEffect, useRef, useState } from 'react';
import type { RemoteTrack } from 'livekit-client';

export function AttachedRemoteVideo({
  track,
  className,
  muted = true,
  volume = 1,
  label,
}: {
  track: RemoteTrack;
  className?: string;
  muted?: boolean;
  volume?: number;
  label: string;
}) {
  const elementRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return undefined;
    track.attach(element);
    void element.play().catch(() => undefined);
    return () => {
      track.detach(element);
      element.srcObject = null;
    };
  }, [track]);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    element.muted = muted;
    element.volume = volume;
  }, [muted, volume]);

  return <video ref={elementRef} className={className} autoPlay playsInline muted={muted} aria-label={label} />;
}

export function AttachedRemoteAudio({ track }: { track: RemoteTrack }) {
  const elementRef = useRef<HTMLAudioElement>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return undefined;
    let active = true;
    track.attach(element);
    void element.play().then(() => {
      if (active) setAutoplayBlocked(false);
    }).catch(() => {
      if (active) setAutoplayBlocked(true);
    });
    return () => {
      active = false;
      track.detach(element);
      element.srcObject = null;
    };
  }, [track]);

  return <>
    <audio ref={elementRef} autoPlay aria-hidden="true" />
    {autoplayBlocked && <button className="theater-call-audio-unlock" type="button" onClick={() => {
      const element = elementRef.current;
      if (element) void element.play().then(() => setAutoplayBlocked(false)).catch(() => setAutoplayBlocked(true));
    }}>Enable room audio</button>}
  </>;
}
