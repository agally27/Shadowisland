import type { SurfaceKind } from '../world/terrain/TerrainHeightSampler';
import type { AlertPhase } from '../core/GameEvents';

/**
 * Procedural Web Audio: wind ambience, footsteps and alert stingers, all
 * synthesised (no audio files to license or download). The context starts on
 * the first user gesture as browsers require. Authored sound banks can later
 * replace individual generators behind the same methods.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;
  private windStrength = 0.5;
  private time = 0;
  private muted = false;

  constructor(private readonly disabled = false) {}

  /** Must be called from a user gesture (click / key). Safe to call repeatedly. */
  unlock(): void {
    if (this.disabled) return;
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    // Brown-ish noise for natural wind.
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.1);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.setVolume(this.volume);
  }

  setWind(strength: number): void {
    this.windStrength = strength;
  }

  update(dt: number): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    this.time += dt;
    // Gusting: layered slow oscillations modulate level and pitch.
    const gust = 0.6 + 0.25 * Math.sin(this.time * 0.31) + 0.15 * Math.sin(this.time * 0.97 + 1.3);
    const level = (0.05 + this.windStrength * 0.16) * gust;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(level, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(280 + gust * 420 * (0.6 + this.windStrength), t, 0.3);
  }

  footstep(surface: SurfaceKind, intensity: number): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const hard = surface === 'road' || surface === 'pad' || surface === 'rock';
    filter.type = hard ? 'bandpass' : 'lowpass';
    filter.frequency.value = (hard ? 1400 : 900) * (0.85 + Math.random() * 0.3);
    filter.Q.value = hard ? 1.2 : 0.7;
    const peak = 0.55 * intensity * (hard ? 0.8 : 1);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (hard ? 0.09 : 0.16));
    src.playbackRate.value = 1.5 + Math.random();
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t, Math.random() * 1.5, 0.2);
  }

  /** Short tonal stinger when the alert phase escalates. */
  alertStinger(phase: AlertPhase): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const notes = phase === 'alert' ? [880, 1174] : phase === 'caution' ? [523, 440] : phase === 'evasion' ? [660, 587] : [392];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = phase === 'alert' ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      const start = t + i * 0.12;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(phase === 'alert' ? 0.12 : 0.08, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(g).connect(this.master!);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  uiClick(): void {
    if (!this.ctx || !this.master) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    osc.frequency.value = 1200;
    g.gain.setValueAtTime(0.04, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  dispose(): void {
    void this.ctx?.close();
  }
}
