import { useCallback, useEffect, useRef } from 'react';

type WindowWithAudio = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

export function useTicketTearSound() {
  const contextRef = useRef<AudioContext | null>(null);

  const prepare = useCallback(() => {
    if (typeof window === 'undefined') return;
    const browserWindow = window as WindowWithAudio;
    const AudioContextConstructor = browserWindow.AudioContext ?? browserWindow.webkitAudioContext;
    if (!AudioContextConstructor) return;
    contextRef.current ??= new AudioContextConstructor();
    const context = contextRef.current;
    if (context?.state === 'suspended') void context.resume().catch(() => undefined);
  }, []);

  const play = useCallback(() => {
    prepare();
    const context = contextRef.current;
    if (!context || context.state === 'closed') return;

    const startAt = context.currentTime;
    const sampleCount = Math.floor(context.sampleRate * 0.095);
    const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < sampleCount; index += 1) {
      const fade = 1 - index / sampleCount;
      samples[index] = (Math.random() * 2 - 1) * fade * fade;
    }

    const noise = context.createBufferSource();
    noise.buffer = buffer;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(1850, startAt);
    band.Q.setValueAtTime(0.85, startAt);
    const noiseGain = context.createGain();
    noiseGain.gain.setValueAtTime(0.0001, startAt);
    noiseGain.gain.exponentialRampToValueAtTime(0.11, startAt + 0.006);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.09);
    noise.connect(band).connect(noiseGain).connect(context.destination);
    noise.start(startAt);
    noise.stop(startAt + 0.1);

    const tick = context.createOscillator();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(150, startAt);
    tick.frequency.exponentialRampToValueAtTime(72, startAt + 0.035);
    const tickGain = context.createGain();
    tickGain.gain.setValueAtTime(0.055, startAt);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.045);
    tick.connect(tickGain).connect(context.destination);
    tick.start(startAt);
    tick.stop(startAt + 0.05);
  }, [prepare]);

  useEffect(() => () => {
    const context = contextRef.current;
    if (context && context.state !== 'closed') void context.close();
  }, []);

  return { prepare, play };
}
