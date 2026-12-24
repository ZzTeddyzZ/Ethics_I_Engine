import { lengthOf, rightFromYaw, dot, sub, type ReadonlyVec3 } from '../core/math';
import type { System } from '../core/System';

/** A short synthesized sound, so that no asset files are needed. */
export interface SoundDefinition {
  wave: 'noise' | 'sine' | 'square' | 'sawtooth' | 'triangle';
  /** Pitch, or the low-pass cutoff for noise, in Hz. */
  frequency: number;
  endFrequency?: number;
  seconds: number;
  /** 0 to 1. */
  volume: number;
}

export interface Listener {
  readonly position: ReadonlyVec3;
  readonly yaw: number;
}

const MAX_VOICES = 24;
/** Distance at which positional sounds are half as loud. */
const HALF_DISTANCE = 12;

/**
 * Plays synthesized sounds through Web Audio. Silent where Web Audio is absent,
 * and until `unlock` is called from a user gesture, as browsers require.
 */
export class AudioSystem implements System {
  readonly id = 'audio';
  volume = 0.5;
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private voices = 0;

  constructor(private readonly listener?: () => Listener) {}

  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    this.context ??= new AudioContext();
    void this.context.resume().catch(() => {});
  }

  /** Plays at the listener, or at a position with distance falloff and panning. */
  play(sound: SoundDefinition | undefined, position?: ReadonlyVec3): void {
    const context = this.context;
    if (!sound || !context || context.state !== 'running' || this.voices >= MAX_VOICES) return;

    let level = sound.volume * this.volume;
    let pan = 0;
    const ear = this.listener?.();
    if (position && ear) {
      const offset = sub(position, ear.position);
      const distance = lengthOf(offset);
      level /= 1 + distance / HALF_DISTANCE;
      if (distance > 0.5) pan = dot(offset, rightFromYaw(ear.yaw)) / distance;
    }

    const now = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, level), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + sound.seconds);
    const panner = context.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    gain.connect(panner).connect(context.destination);

    const source = this.createSource(context, sound, gain, now);
    this.voices++;
    source.onended = () => {
      this.voices--;
      panner.disconnect();
    };
    source.start(now);
    source.stop(now + sound.seconds);
  }

  dispose(): void {
    void this.context?.close().catch(() => {});
    this.context = null;
  }

  private createSource(
    context: AudioContext,
    sound: SoundDefinition,
    output: AudioNode,
    now: number,
  ): AudioScheduledSourceNode {
    const end = Math.max(20, sound.endFrequency ?? sound.frequency);
    if (sound.wave === 'noise') {
      const source = context.createBufferSource();
      source.buffer = this.noiseBuffer(context);
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(sound.frequency, now);
      filter.frequency.exponentialRampToValueAtTime(end, now + sound.seconds);
      source.connect(filter).connect(output);
      return source;
    }
    const oscillator = context.createOscillator();
    oscillator.type = sound.wave;
    oscillator.frequency.setValueAtTime(sound.frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + sound.seconds);
    oscillator.connect(output);
    return oscillator;
  }

  private noiseBuffer(context: AudioContext): AudioBuffer {
    if (!this.noise) {
      this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }
}
