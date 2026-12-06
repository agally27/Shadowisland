/**
 * Shared synthesis building blocks for the procedural audio: noise buffers,
 * a generated reverb impulse, and one-shot voices (filtered noise bursts,
 * enveloped tones, snow-crunch grains). Every sound in the game is made from
 * these, so there are no audio files to license or download.
 */
export interface SoundKit {
  readonly ctx: BaseAudioContext;
  /** Brown noise: wind, rumble, soft impacts. */
  readonly brown: AudioBuffer;
  /** White noise: clicks, hiss, snow grains, radio static. */
  readonly white: AudioBuffer;
}

export const midiToFreq = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Small deterministic PRNG (so a rendered soundtrack is repeatable). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createKit(ctx: BaseAudioContext): SoundKit {
  const rand = rng(77);
  const len = Math.floor(ctx.sampleRate * 3);
  const brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const white = ctx.createBuffer(1, len, ctx.sampleRate);
  const b = brown.getChannelData(0);
  const w = white.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const x = rand() * 2 - 1;
    w[i] = x * 0.6;
    last = (last + 0.02 * x) / 1.02;
    b[i] = last * 3.5;
  }
  return { ctx, brown, white };
}

/** Stereo impulse response: decaying, darkening noise (a snowy valley / room). */
export function createImpulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const rand = rng(311);
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // Low-pass the tail progressively so it darkens as it decays.
      const k = 0.9 - 0.75 * t;
      lp = lp + k * ((rand() * 2 - 1) - lp);
      d[i] = lp * Math.pow(1 - t, decay) * (i < ctx.sampleRate * 0.01 ? i / (ctx.sampleRate * 0.01) : 1);
    }
  }
  return buf;
}

export interface BurstOptions {
  freq: number;
  q?: number;
  type?: BiquadFilterType;
  peak: number;
  attack?: number;
  decay: number;
  rate?: number;
  noise?: 'brown' | 'white';
  /** Filter frequency at the end of the burst (sweep). */
  endFreq?: number;
}

/** Filtered noise burst. */
export function burst(k: SoundKit, dest: AudioNode, at: number, o: BurstOptions, offset = Math.random() * 2): void {
  const ctx = k.ctx;
  const src = ctx.createBufferSource();
  src.buffer = o.noise === 'white' ? k.white : k.brown;
  src.playbackRate.value = o.rate ?? 1;
  const filter = ctx.createBiquadFilter();
  filter.type = o.type ?? 'bandpass';
  filter.frequency.setValueAtTime(o.freq, at);
  if (o.endFreq) filter.frequency.exponentialRampToValueAtTime(o.endFreq, at + o.decay);
  filter.Q.value = o.q ?? 1;
  const g = ctx.createGain();
  const attack = o.attack ?? 0.004;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(o.peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0006, at + attack + o.decay);
  src.connect(filter).connect(g).connect(dest);
  src.start(at, offset, attack + o.decay + 0.05);
}

export interface ToneOptions {
  freq: number;
  type?: OscillatorType;
  peak: number;
  attack?: number;
  decay: number;
  /** Pitch at the end of the decay (glide). */
  endFreq?: number;
  detune?: number;
}

/** Enveloped oscillator. */
export function tone(k: SoundKit, dest: AudioNode, at: number, o: ToneOptions): void {
  const ctx = k.ctx;
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, at);
  if (o.endFreq) osc.frequency.exponentialRampToValueAtTime(o.endFreq, at + (o.attack ?? 0.005) + o.decay);
  if (o.detune) osc.detune.value = o.detune;
  const g = ctx.createGain();
  const attack = o.attack ?? 0.005;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(o.peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0005, at + attack + o.decay);
  osc.connect(g).connect(dest);
  osc.start(at);
  osc.stop(at + attack + o.decay + 0.05);
}

/** Short square click (mechanisms, UI). */
export function click(k: SoundKit, dest: AudioNode, at: number, freq: number, peak: number, length = 0.025): void {
  const osc = k.ctx.createOscillator();
  const g = k.ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(peak, at);
  g.gain.exponentialRampToValueAtTime(0.0005, at + length);
  osc.connect(g).connect(dest);
  osc.start(at);
  osc.stop(at + length + 0.01);
}

/** Boot in packed snow: a cluster of tiny bright grains over a soft thud. */
export function crunch(k: SoundKit, dest: AudioNode, at: number, level: number, bright = 1): void {
  burst(k, dest, at, { freq: 260, q: 0.7, type: 'lowpass', peak: level * 0.5, decay: 0.09, rate: 0.8 });
  const grains = 4 + Math.floor(Math.random() * 3);
  for (let i = 0; i < grains; i++) {
    const t = at + 0.008 + Math.random() * 0.075;
    burst(k, dest, t, {
      freq: (1700 + Math.random() * 2600) * bright,
      q: 2.2,
      type: 'bandpass',
      peak: level * (0.22 + Math.random() * 0.3),
      attack: 0.001,
      decay: 0.012 + Math.random() * 0.02,
      noise: 'white',
    });
  }
}
