import { useEffect, useRef, useState } from 'react';
import {
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type RemoteParticipant,
  type RemoteTrack,
} from 'livekit-client';
import { getLiveKitToken, type LobbyAccess } from '../services/rooms';

export type LiveKitTrack = {
  id: string;
  identity: string;
  displayName: string;
  name: string;
  kind: Track.Kind;
  source: Track.Source;
  track: RemoteTrack;
};

export type LiveKitCallStatus = 'inactive' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable';

function describeError(error: unknown) {
  return error instanceof Error ? error.message : 'The live room could not be connected.';
}

function trackId(identity: string, trackSid: string) {
  return `${identity}:${trackSid}`;
}

function remoteTracksFor(room: Room): LiveKitTrack[] {
  const tracks: LiveKitTrack[] = [];
  for (const participant of room.remoteParticipants.values()) {
    for (const publication of participant.trackPublications.values()) {
      if (!publication.track || (publication.kind !== Track.Kind.Video && publication.kind !== Track.Kind.Audio)) continue;
      tracks.push({
        id: trackId(participant.identity, publication.trackSid),
        identity: participant.identity,
        displayName: participant.name || participant.identity,
        name: publication.trackName,
        kind: publication.kind,
        source: publication.source,
        track: publication.track as RemoteTrack,
      });
    }
  }
  return tracks;
}

export function useLiveKitCall(input: {
  enabled: boolean;
  roomId: string;
  access: LobbyAccess | null;
  participantToken: string;
  cameraStream: MediaStream | null;
  microphoneStream: MediaStream | null;
  microphoneEnabled: boolean;
}) {
  const [room, setRoom] = useState<Room | null>(null);
  const [status, setStatus] = useState<LiveKitCallStatus>('inactive');
  const [error, setError] = useState('');
  const [tracks, setTracks] = useState<LiveKitTrack[]>([]);
  const microphonePublicationRef = useRef<LocalTrackPublication | null>(null);
  const microphoneEnabledRef = useRef(input.microphoneEnabled);
  microphoneEnabledRef.current = input.microphoneEnabled;

  useEffect(() => {
    if (!input.enabled || !input.access) {
      setRoom(null);
      setStatus('inactive');
      setTracks([]);
      setError('');
      return undefined;
    }

    let cancelled = false;
    const liveRoom = new Room({ adaptiveStream: true, dynacast: true });
    setStatus('connecting');
    setError('');

    const refreshTracks = () => setTracks(remoteTracksFor(liveRoom));
    const onSubscribed = (track: RemoteTrack, publication: { trackSid: string; trackName: string; kind: Track.Kind; source: Track.Source }, participant: RemoteParticipant) => {
      setTracks(current => {
        const id = trackId(participant.identity, publication.trackSid);
        return [
          ...current.filter(item => item.id !== id),
          {
            id,
            identity: participant.identity,
            displayName: participant.name || participant.identity,
            name: publication.trackName,
            kind: publication.kind,
            source: publication.source,
            track,
          },
        ];
      });
    };
    const onUnsubscribed = (_track: RemoteTrack, publication: { trackSid: string }, participant: RemoteParticipant) => {
      const id = trackId(participant.identity, publication.trackSid);
      setTracks(current => current.filter(item => item.id !== id));
    };
    const onParticipantDisconnected = (participant: RemoteParticipant) => {
      setTracks(current => current.filter(item => item.identity !== participant.identity));
    };
    const onReconnecting = () => setStatus('reconnecting');
    const onReconnected = () => {
      setStatus('connected');
      refreshTracks();
    };
    const onDisconnected = () => {
      setStatus('inactive');
      setTracks([]);
      setRoom(null);
    };

    liveRoom
      .on(RoomEvent.TrackSubscribed, onSubscribed)
      .on(RoomEvent.TrackUnsubscribed, onUnsubscribed)
      .on(RoomEvent.ParticipantConnected, refreshTracks)
      .on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected)
      .on(RoomEvent.Reconnecting, onReconnecting)
      .on(RoomEvent.Reconnected, onReconnected)
      .on(RoomEvent.Disconnected, onDisconnected);

    void (async () => {
      try {
        const { url, token } = await getLiveKitToken({
          roomId: input.roomId,
          access: input.access!,
          participantToken: input.participantToken,
        });
        if (cancelled) return;
        await liveRoom.connect(url, token);
        if (cancelled) {
          await liveRoom.disconnect();
          return;
        }
        setRoom(liveRoom);
        setStatus('connected');
        refreshTracks();
      } catch (cause) {
        if (cancelled) return;
        setStatus('unavailable');
        setError(describeError(cause));
        await liveRoom.disconnect().catch(() => undefined);
      }
    })();

    return () => {
      cancelled = true;
      liveRoom
        .off(RoomEvent.TrackSubscribed, onSubscribed)
        .off(RoomEvent.TrackUnsubscribed, onUnsubscribed)
        .off(RoomEvent.ParticipantConnected, refreshTracks)
        .off(RoomEvent.ParticipantDisconnected, onParticipantDisconnected)
        .off(RoomEvent.Reconnecting, onReconnecting)
        .off(RoomEvent.Reconnected, onReconnected)
        .off(RoomEvent.Disconnected, onDisconnected);
      void liveRoom.disconnect();
      setRoom(current => current === liveRoom ? null : current);
      setTracks([]);
    };
  }, [input.access, input.enabled, input.participantToken, input.roomId]);

  useEffect(() => {
    if (!room || !input.cameraStream) return undefined;
    const mediaTrack = input.cameraStream.getVideoTracks()[0];
    if (!mediaTrack) return undefined;
    let cancelled = false;
    let publication: LocalTrackPublication | undefined;
    void room.localParticipant.publishTrack(mediaTrack, {
      name: 'f2-camera',
      source: Track.Source.Camera,
    }).then(nextPublication => {
      publication = nextPublication;
      if (cancelled) void room.localParticipant.unpublishTrack(mediaTrack, false);
    }).catch(cause => {
      if (!cancelled) setError(`Camera could not be shared: ${describeError(cause)}`);
    });
    return () => {
      cancelled = true;
      if (publication) void room.localParticipant.unpublishTrack(mediaTrack, false);
    };
  }, [input.cameraStream, room]);

  useEffect(() => {
    if (!room || !input.microphoneStream) return undefined;
    const mediaTrack = input.microphoneStream.getAudioTracks()[0];
    if (!mediaTrack) return undefined;
    let cancelled = false;
    let publication: LocalTrackPublication | undefined;
    void room.localParticipant.publishTrack(mediaTrack, {
      name: 'f2-microphone',
      source: Track.Source.Microphone,
    }).then(nextPublication => {
      publication = nextPublication;
      microphonePublicationRef.current = nextPublication;
      if (!microphoneEnabledRef.current) void nextPublication.mute();
      if (cancelled) void room.localParticipant.unpublishTrack(mediaTrack, false);
    }).catch(cause => {
      if (!cancelled) setError(`Microphone could not be shared: ${describeError(cause)}`);
    });
    return () => {
      cancelled = true;
      if (microphonePublicationRef.current === publication) microphonePublicationRef.current = null;
      if (publication) void room.localParticipant.unpublishTrack(mediaTrack, false);
    };
  }, [input.microphoneStream, room]);

  useEffect(() => {
    const publication = microphonePublicationRef.current;
    if (!publication) return;
    void (input.microphoneEnabled ? publication.unmute() : publication.mute()).catch(cause => {
      setError(`Microphone setting could not be changed: ${describeError(cause)}`);
    });
  }, [input.microphoneEnabled]);

  return { room, status, error, tracks };
}
