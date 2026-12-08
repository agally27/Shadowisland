import type { SurfaceKind } from '../world/terrain/TerrainHeightSampler';
import type { AlertPhase } from '../core/GameEvents';
import type { SoundKit } from './SoundKit';
import { burst, click, createImpulse, createKit, crunch, midiToFreq, tone } from './SoundKit';
import { SuspenseScore } from './SuspenseScore';
import type { Vec3Like } from './Ambience';
import { Ambience, spatialNode } from './Ambience';

/** Guard footsteps further than this are not played at all. */
const GUARD_STEP_RANGE = 30;

/**
 * Procedural Web Audio facade. Everything is synthesised (no audio files to
 * license or download). Routing:
 *
 *   music ─┐
 *   sfx ───┼─▶ master ─▶ destination        (+ shared reverb send)
 *   ambience┘
 *
 * The context starts on the first user gesture as browsers require and is
 * suspended while the tab is hidden. In test mode the manager is disabled
 * and every method is a no-op. World sounds (guard steps, generators, radios,
 * doors) are positional; the listener follows the camera.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private kit: SoundKit | null = null;
  private master: GainNode | null = null;
  private output: AudioNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private score: SuspenseScore | null = null;
  private ambience: Ambience | null = null;
  private meters: Record<'master' | 'music' | 'sfx' | 'ambience', AnalyserNode> | null = null;
  private volume = 0.7;
  private musicVolume = 0.5;
  private muted = false;
  private paused = false;
  private readonly listener = { x: 0, y: 0, z: 0 };
  private pendingEmitters: Array<{ kind: 'generator' | 'radio'; p: Vec3Like }> = [];
  private wantScore = false;

  constructor(private readonly disabled = false) {}

  get enabled(): boolean {
    return this.ctx !== null;
  }

  /** Must be called from a user gesture (click / key). Safe to call repeatedly. */
  unlock(): void {
    if (this.disabled) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.kit = createKit(ctx);
    this.master = ctx.createGain();
    // Gentle bus compression keeps shots and stingers from clipping.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    const makeup = ctx.createGain();
    makeup.gain.value = 1.7;
    // Brick-wall-ish limiter so the loudest moments never clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.1;
    this.master.connect(comp).connect(makeup).connect(limiter).connect(ctx.destination);
    this.output = limiter;
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.ambienceBus = ctx.createGain();
    for (const b of [this.musicBus, this.sfxBus, this.ambienceBus]) b.connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = createImpulse(ctx, 3.8, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.reverb.connect(wet).connect(this.master);

    const meter = (node: AudioNode) => {
      const a = ctx.createAnalyser();
      a.fftSize = 2048;
      node.connect(a);
      return a;
    };
    this.meters = { master: meter(this.master), music: meter(this.musicBus), sfx: meter(this.sfxBus), ambience: meter(this.ambienceBus) };

    this.score = new SuspenseScore(this.kit, this.musicBus, this.reverb);
    this.ambience = new Ambience(this.kit, this.ambienceBus);
    for (const e of this.pendingEmitters) this.addEmitter(e.kind, e.p);
    this.pendingEmitters = [];
    if (this.wantScore) this.score.start(ctx.currentTime);
    this.applyVolumes();

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  private get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.master) return;
    const t = this.now;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.1);
    this.musicBus!.gain.setTargetAtTime(this.musicVolume * 1.5, t, 0.2);
    this.sfxBus!.gain.setTargetAtTime(1, t, 0.1);
    this.ambienceBus!.gain.setTargetAtTime(this.paused ? 0.35 : 1, t, 0.3);
  }

  setVolume(v: number): void {
    this.volume = v;
    this.applyVolumes();
  }

  setMusicVolume(v: number): void {
    this.musicVolume = v;
    this.applyVolumes();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyVolumes();
  }

  /** Paused: the world goes quiet, the music carries on. */
  setPaused(p: boolean): void {
    this.paused = p;
    this.applyVolumes();
  }

  /** Register a positional ambience source (before or after unlock). */
  addEmitter(kind: 'generator' | 'radio', p: Vec3Like): void {
    if (this.disabled) return;
    if (!this.ambience) {
      this.pendingEmitters.push({ kind, p: { x: p.x, y: p.y, z: p.z } });
      return;
    }
    if (kind === 'generator') this.ambience.addGenerator(p);
    else this.ambience.addRadio(p);
  }

  /** Base power on/off: generators run or spin down. */
  setGenerators(on: boolean, instant = false): void {
    this.ambience?.setGenerators(on, instant);
  }

  /** Breakers thrown: a heavy clunk, an electrical crack and a dying relay buzz. */
  powerDown(p: Vec3Like): void {
    if (!this.kit || !this.sfxBus) return;
    const k = this.kit;
    const node = spatialNode(k.ctx, this.sfxBus, p, 4, 1.2);
    const t = this.now;
    click(k, node, t, 140, 0.5, 0.06);
    tone(k, node, t, { freq: 70, type: 'sine', peak: 0.6, decay: 0.35, endFreq: 40 });
    burst(k, node, t + 0.03, { freq: 3800, q: 1.2, type: 'highpass', peak: 0.35, decay: 0.18, noise: 'white' });
    burst(k, node, t + 0.12, { freq: 5200, q: 2, peak: 0.12, decay: 0.08, noise: 'white' });
    tone(k, node, t + 0.05, { freq: 100, type: 'square', peak: 0.08, decay: 1.4, endFreq: 55 });
  }

  /** Wind speed (m/s) and gust envelope (0..1) from the WindSystem. */
  setWind(speed: number, gust: number): void {
    this.ambience?.setWind(speed, gust);
  }

  /** Listener follows the camera: position and forward direction. */
  setListener(p: Vec3Like, forward: Vec3Like): void {
    this.listener.x = p.x;
    this.listener.y = p.y;
    this.listener.z = p.z;
    const l = this.ctx?.listener;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  // ------------------------------------------------------------------ score
  /** Start (or restart) the background score. */
  startScore(): void {
    this.wantScore = true;
    this.score?.start(this.now);
  }

  /** 0..1 tension of the moment, and 0..1 how close a guard is to spotting you. */
  setTension(intensity: number, detection: number): void {
    this.score?.setTarget(intensity);
    this.score?.setDetection(detection);
  }

  missionComplete(): void {
    this.score?.resolve(this.now);
  }

  captured(): void {
    this.score?.fail(this.now);
  }

  update(dt: number): void {
    if (!this.ctx) return;
    const now = this.now;
    this.score?.update(dt, now);
    this.ambience?.update(dt, now);
  }

  /** RMS level per bus (0..1) and the score's smoothed intensity (debug / tests). */
  levels(): { enabled: boolean; state: string; intensity: number; master: number; music: number; sfx: number; ambience: number } {
    const rms = (a: AnalyserNode | undefined) => {
      if (!a) return 0;
      const buf = new Float32Array(a.fftSize);
      a.getFloatTimeDomainData(buf);
      let s = 0;
      for (const v of buf) s += v * v;
      return Math.sqrt(s / buf.length);
    };
    const m = this.meters;
    return {
      enabled: this.ctx !== null,
      state: this.ctx?.state ?? 'none',
      intensity: this.score?.level ?? 0,
      master: rms(m?.master),
      music: rms(m?.music),
      sfx: rms(m?.sfx),
      ambience: rms(m?.ambience),
    };
  }

  // -------------------------------------------------------------- player
  footstep(surface: SurfaceKind, intensity: number): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now;
    const hard = surface === 'road' || surface === 'pad' || surface === 'rock';
    if (hard) {
      burst(this.kit, this.sfxBus, t, { freq: 1400 * (0.85 + Math.random() * 0.3), q: 1.2, peak: 0.4 * intensity, decay: 0.08, rate: 1.6 + Math.random() });
      burst(this.kit, this.sfxBus, t, { freq: 180, type: 'lowpass', peak: 0.3 * intensity, decay: 0.07 });
    } else {
      crunch(this.kit, this.sfxBus, t, 0.55 * intensity);
    }
  }

  /** A guard's footstep at `p` (positional; skipped when far away). */
  guardStep(p: Vec3Like, running: boolean): void {
    if (!this.kit || !this.sfxBus) return;
    const dx = p.x - this.listener.x;
    const dz = p.z - this.listener.z;
    if (dx * dx + dz * dz > GUARD_STEP_RANGE * GUARD_STEP_RANGE) return;
    const node = spatialNode(this.kit.ctx, this.sfxBus, p, 2, 1.3);
    crunch(this.kit, node, this.now, running ? 0.6 : 0.42, 0.85);
    // Kit rattle on every other step.
    if (Math.random() < 0.4) burst(this.kit, node, this.now + 0.03, { freq: 4200, q: 5, peak: 0.05, decay: 0.05, noise: 'white' });
  }

  /** Breath held (inhale) / released (exhale); `gasp` when it ran out. */
  breath(holding: boolean, gasp = false): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now;
    if (holding) {
      burst(this.kit, this.sfxBus, t, { freq: 900, endFreq: 1700, q: 0.8, peak: 0.07, attack: 0.25, decay: 0.35, noise: 'white' });
    } else {
      burst(this.kit, this.sfxBus, t, { freq: 1300, endFreq: 500, q: 0.7, type: 'bandpass', peak: gasp ? 0.13 : 0.06, attack: gasp ? 0.03 : 0.08, decay: gasp ? 0.7 : 0.9, noise: 'white' });
    }
  }

  // --------------------------------------------------------------- rifle
  /** Scope raised / lowered: cloth shuffle and a soft mechanical tick. */
  scope(on: boolean): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now;
    burst(this.kit, this.sfxBus, t, { freq: 2200, q: 0.6, peak: 0.06, attack: 0.03, decay: 0.16, noise: 'white' });
    click(this.kit, this.sfxBus, t + (on ? 0.14 : 0.04), on ? 2600 : 2100, 0.025, 0.012);
  }

  /** Magnification ring turned. */
  zoomClick(): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now;
    click(this.kit, this.sfxBus, t, 3100, 0.022, 0.01);
    click(this.kit, this.sfxBus, t + 0.035, 2800, 0.016, 0.01);
  }

  /** Suppressed rifle shot: a hard cough, the action slapping, a low thump, a valley echo. */
  rifleShot(): void {
    if (!this.kit || !this.sfxBus || !this.reverb) return;
    const t = this.now;
    const k = this.kit;
    burst(k, this.sfxBus, t, { freq: 900, q: 0.6, type: 'lowpass', peak: 0.9, decay: 0.22, rate: 0.7 });
    burst(k, this.sfxBus, t, { freq: 2600, q: 2.5, peak: 0.35, decay: 0.05, rate: 1.4 });
    tone(k, this.sfxBus, t, { freq: 120, endFreq: 42, peak: 0.5, attack: 0.002, decay: 0.2 });
    burst(k, this.reverb, t, { freq: 700, q: 0.6, type: 'lowpass', peak: 0.35, decay: 0.3 });
    // Echo off the cliffs.
    burst(k, this.sfxBus, t + 0.55, { freq: 420, q: 0.5, type: 'lowpass', peak: 0.12, attack: 0.02, decay: 0.5 });
    burst(k, this.sfxBus, t + 1.2, { freq: 330, q: 0.5, type: 'lowpass', peak: 0.06, attack: 0.04, decay: 0.7 });
  }

  /** Bolt cycled: up, back, forward, down. */
  boltCycle(delay = 0.35): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now + delay;
    click(this.kit, this.sfxBus, t, 1900, 0.05);
    burst(this.kit, this.sfxBus, t + 0.09, { freq: 3200, q: 3, peak: 0.12, decay: 0.08, rate: 1.2 });
    burst(this.kit, this.sfxBus, t + 0.3, { freq: 2800, q: 3, peak: 0.14, decay: 0.07, rate: 1.1 });
    click(this.kit, this.sfxBus, t + 0.42, 1500, 0.06);
  }

  /** Magazine out, magazine in, bolt. */
  rifleReload(): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now;
    click(this.kit, this.sfxBus, t + 0.25, 1100, 0.05);
    burst(this.kit, this.sfxBus, t + 0.3, { freq: 1800, q: 2, peak: 0.1, decay: 0.12 });
    click(this.kit, this.sfxBus, t + 1.6, 900, 0.07);
    burst(this.kit, this.sfxBus, t + 1.62, { freq: 1500, q: 2, peak: 0.14, decay: 0.1 });
    this.boltCycle(2.4);
  }

  /** Distant bullet impact; `body` for a hit on a person. */
  rifleImpact(distance: number, body: boolean): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now + Math.min(0.5, distance / 900);
    const v = Math.max(0.05, Math.min(0.5, 30 / Math.max(30, distance)));
    if (body) burst(this.kit, this.sfxBus, t, { freq: 320, q: 0.8, type: 'lowpass', peak: v * 1.2, decay: 0.12, rate: 0.6 });
    else burst(this.kit, this.sfxBus, t, { freq: 1600, q: 1, peak: v, decay: 0.09, rate: 1.1 });
  }

  /** Dry click: empty magazine. */
  dryFire(): void {
    if (!this.kit || !this.sfxBus) return;
    click(this.kit, this.sfxBus, this.now, 2200, 0.05);
  }

  /** A body dropping into snow at `p`. */
  bodyFall(p: Vec3Like, delay: number): void {
    if (!this.kit || !this.sfxBus) return;
    const node = spatialNode(this.kit.ctx, this.sfxBus, p, 4, 1.1);
    const t = this.now + delay;
    tone(this.kit, node, t, { freq: 85, endFreq: 40, peak: 0.45, decay: 0.3 });
    burst(this.kit, node, t, { freq: 400, q: 0.6, type: 'lowpass', peak: 0.5, decay: 0.25 });
    crunch(this.kit, node, t + 0.12, 0.4, 0.7);
  }

  // --------------------------------------------------------------- world
  /** Heavy steel door: latch, hinge groan, and a clang when it shuts. */
  door(p: Vec3Like, opening: boolean): void {
    if (!this.kit || !this.sfxBus || !this.reverb) return;
    const k = this.kit;
    const ctx = k.ctx;
    const node = spatialNode(ctx, this.sfxBus, p, 3, 1.2);
    const t = this.now;
    click(k, node, t, 900, 0.12, 0.03);
    burst(k, node, t + 0.01, { freq: 2400, q: 4, peak: 0.12, decay: 0.05, noise: 'white' });
    // Hinge groan: a buzzy saw wandering in pitch through a resonant band.
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f0 = opening ? 95 : 120;
    o.frequency.setValueAtTime(f0, t + 0.08);
    o.frequency.linearRampToValueAtTime(f0 * 1.35, t + 0.35);
    o.frequency.linearRampToValueAtTime(f0 * 1.1, t + 0.6);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650;
    bp.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t + 0.08);
    g.gain.linearRampToValueAtTime(0.5, t + 0.18);
    g.gain.linearRampToValueAtTime(0.3, t + 0.45);
    g.gain.linearRampToValueAtTime(0, t + 0.65);
    o.connect(bp).connect(g).connect(node);
    o.start(t + 0.08);
    o.stop(t + 0.7);
    if (!opening) {
      tone(k, node, t + 0.62, { freq: 110, endFreq: 70, peak: 0.6, decay: 0.35 });
      burst(k, node, t + 0.62, { freq: 1800, q: 6, peak: 0.3, decay: 0.4 });
      burst(k, this.reverb, t + 0.62, { freq: 600, q: 1, peak: 0.12, decay: 0.4 });
      click(k, node, t + 0.7, 700, 0.1, 0.03);
    }
  }

  /** Papers gathered and pocketed. */
  pickup(): void {
    if (!this.kit || !this.sfxBus) return;
    const t = this.now;
    for (let i = 0; i < 5; i++) {
      burst(this.kit, this.sfxBus, t + i * 0.07 + Math.random() * 0.03, { freq: 3800 + Math.random() * 1500, q: 1.2, type: 'highpass', peak: 0.07, attack: 0.01, decay: 0.06, noise: 'white' });
    }
    burst(this.kit, this.sfxBus, t + 0.4, { freq: 600, q: 0.8, peak: 0.1, decay: 0.12 });
  }

  // ------------------------------------------------------------ stingers
  /** Short musical stinger when the alert phase changes (on the SFX bus: it is gameplay feedback). */
  alertStinger(phase: AlertPhase): void {
    if (!this.kit || !this.sfxBus || !this.reverb) return;
    const k = this.kit;
    const t = this.now;
    if (phase === 'alert') {
      // Low hit + a dissonant brass-like stab.
      tone(k, this.sfxBus, t, { freq: 80, endFreq: 36, peak: 0.55, decay: 1.2 });
      burst(k, this.sfxBus, t, { freq: 260, type: 'lowpass', peak: 0.35, decay: 0.6 });
      for (const m of [50, 56, 62, 63]) {
        tone(k, this.sfxBus, t, { freq: midiToFreq(m), type: 'sawtooth', peak: 0.03, attack: 0.01, decay: 0.9 });
        tone(k, this.reverb, t, { freq: midiToFreq(m), type: 'sawtooth', peak: 0.02, attack: 0.01, decay: 1.2 });
      }
    } else if (phase === 'caution') {
      // Something is wrong: a rising, unresolved swell.
      for (const m of [69, 70]) tone(k, this.reverb, t, { freq: midiToFreq(m), type: 'triangle', peak: 0.05, attack: 0.6, decay: 1.4 });
      tone(k, this.sfxBus, t, { freq: 60, endFreq: 45, peak: 0.25, attack: 0.02, decay: 0.8 });
    } else if (phase === 'evasion') {
      for (const m of [62, 65]) tone(k, this.reverb, t, { freq: midiToFreq(m), type: 'triangle', peak: 0.04, attack: 0.2, decay: 1.6 });
    } else {
      // Back to infiltration: a quiet descending sigh.
      tone(k, this.reverb, t, { freq: midiToFreq(69), peak: 0.05, decay: 1.5 });
      tone(k, this.reverb, t + 0.35, { freq: midiToFreq(62), peak: 0.05, decay: 2 });
    }
  }

  /** Objective done: two clear bell notes. */
  objectiveChime(): void {
    if (!this.kit || !this.sfxBus || !this.reverb) return;
    const t = this.now;
    [81, 86].forEach((m, i) => {
      tone(this.kit!, this.sfxBus!, t + i * 0.16, { freq: midiToFreq(m), peak: 0.08, decay: 1.4 });
      tone(this.kit!, this.reverb!, t + i * 0.16, { freq: midiToFreq(m), peak: 0.05, decay: 1.4 });
      tone(this.kit!, this.sfxBus!, t + i * 0.16, { freq: midiToFreq(m) * 2.76, peak: 0.02, decay: 0.4 });
    });
  }

  /** Checkpoint saved: a soft blip. */
  checkpoint(): void {
    if (!this.kit || !this.sfxBus) return;
    tone(this.kit, this.sfxBus, this.now, { freq: 1320, peak: 0.03, decay: 0.15 });
  }

  uiClick(): void {
    if (!this.kit || !this.sfxBus) return;
    tone(this.kit, this.sfxBus, this.now, { freq: 1200, peak: 0.04, attack: 0.001, decay: 0.05 });
  }

  /** Record the final mix for `seconds` (debug); resolves to a base64 WebM/Opus file. */
  record(seconds: number): Promise<string> {
    const ctx = this.ctx;
    const out = this.output;
    if (!(ctx instanceof AudioContext) || !out || typeof MediaRecorder === 'undefined') return Promise.resolve('');
    const dest = ctx.createMediaStreamDestination();
    out.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    return new Promise((resolve) => {
      rec.onstop = () => {
        out.disconnect(dest);
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
        reader.readAsDataURL(new Blob(chunks, { type: 'audio/webm' }));
      };
      rec.start(500);
      setTimeout(() => rec.stop(), seconds * 1000);
    });
  }

  dispose(): void {
    void this.ctx?.close();
  }
}
