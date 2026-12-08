import type { SoundKit } from './SoundKit';
import { burst, click } from './SoundKit';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/** A PannerNode placed in the world (inverse-square-ish falloff). */
export function spatialNode(ctx: BaseAudioContext, dest: AudioNode, p: Vec3Like, refDistance = 3, rolloff = 1.4): PannerNode {
  const panner = ctx.createPanner();
  panner.panningModel = 'equalpower';
  panner.distanceModel = 'exponential';
  panner.refDistance = refDistance;
  panner.rolloffFactor = rolloff;
  panner.maxDistance = 400;
  if (panner.positionX) {
    panner.positionX.value = p.x;
    panner.positionY.value = p.y;
    panner.positionZ.value = p.z;
  } else {
    panner.setPosition(p.x, p.y, p.z);
  }
  panner.connect(dest);
  return panner;
}

interface Radio {
  position: Vec3Like;
  panner: PannerNode;
  next: number;
}

/**
 * Environmental sound bed:
 *  - Wind, driven by the real WindSystem (speed and gust envelope): a low
 *    rumble, a broadband whoosh that drifts across the stereo field, and a
 *    thin whistle that only sings during gusts.
 *  - Positional machinery: diesel generators humming where they stand.
 *  - Radio chatter: garbled transmissions with squelch clicks from the
 *    command post and the comms mast, every so often.
 */
export class Ambience {
  private readonly rumbleGain: GainNode;
  private readonly whooshGain: GainNode;
  private readonly whooshFilter: BiquadFilterNode;
  private readonly whooshPan: StereoPannerNode;
  private readonly whistleGain: GainNode;
  private readonly whistleFilter: BiquadFilterNode;
  private readonly radios: Radio[] = [];
  /** Generator voices: master gain and oscillators (for the spin-down). */
  private readonly generators: Array<{ gain: GainNode; oscs: Array<{ o: OscillatorNode; f: number }> }> = [];
  private time = 0;
  private speed = 0;
  private gust = 0;
  /** Scales the wind bed (pause / interiors). */
  windLevel = 1;

  constructor(private readonly k: SoundKit, private readonly dest: AudioNode) {
    const ctx = k.ctx;
    const loop = (buffer: AudioBuffer, rate: number) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start(0, Math.random() * 2);
      return s;
    };

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 200;
    const rumbleHp = ctx.createBiquadFilter();
    rumbleHp.type = 'highpass';
    rumbleHp.frequency.value = 45;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    loop(k.brown, 0.6).connect(rumbleHp).connect(rumbleFilter).connect(this.rumbleGain).connect(dest);

    this.whooshFilter = ctx.createBiquadFilter();
    this.whooshFilter.type = 'bandpass';
    this.whooshFilter.frequency.value = 450;
    this.whooshFilter.Q.value = 0.7;
    this.whooshGain = ctx.createGain();
    this.whooshGain.gain.value = 0;
    this.whooshPan = ctx.createStereoPanner();
    const whooshHp = ctx.createBiquadFilter();
    whooshHp.type = 'highpass';
    whooshHp.frequency.value = 160;
    loop(k.brown, 1.1).connect(whooshHp).connect(this.whooshFilter).connect(this.whooshGain).connect(this.whooshPan).connect(dest);

    this.whistleFilter = ctx.createBiquadFilter();
    this.whistleFilter.type = 'bandpass';
    this.whistleFilter.frequency.value = 1200;
    this.whistleFilter.Q.value = 22;
    this.whistleGain = ctx.createGain();
    this.whistleGain.gain.value = 0;
    loop(k.white, 1).connect(this.whistleFilter).connect(this.whistleGain).connect(dest);
  }

  /** speed: wind m/s; gust: 0..1 envelope of the current gust. */
  setWind(speed: number, gust: number): void {
    this.speed = speed;
    this.gust = gust;
  }

  /** A diesel generator humming at `p`. */
  addGenerator(p: Vec3Like): void {
    const ctx = this.k.ctx;
    const panner = spatialNode(ctx, this.dest, p, 3.5, 1.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g = ctx.createGain();
    g.gain.value = 0.12;
    const master = ctx.createGain();
    lp.connect(g).connect(master).connect(panner);
    const gen = { gain: master, oscs: [] as Array<{ o: OscillatorNode; f: number }> };
    this.generators.push(gen);
    for (const [f, type, level] of [[49, 'sawtooth', 0.5], [98.5, 'square', 0.18], [24.5, 'sine', 0.6]] as const) {
      const o = ctx.createOscillator();
      gen.oscs.push({ o, f });
      o.type = type;
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = level;
      o.connect(og).connect(lp);
      o.start();
    }
    // Engine knock: a slow amplitude wobble.
    const wob = ctx.createOscillator();
    wob.frequency.value = 6.3;
    const wobDepth = ctx.createGain();
    wobDepth.gain.value = 0.03;
    wob.connect(wobDepth).connect(g.gain);
    wob.start();
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.k.brown;
    hiss.loop = true;
    const hf = ctx.createBiquadFilter();
    hf.type = 'bandpass';
    hf.frequency.value = 900;
    const hg = ctx.createGain();
    hg.gain.value = 0.05;
    hiss.connect(hf).connect(hg).connect(master);
    hiss.start(0, Math.random() * 2);
  }

  /**
   * Run or stop the generators. Stopping spins them down (pitch sags, then the
   * hum dies over a few seconds); `instant` skips the ramp (checkpoint restore).
   */
  setGenerators(on: boolean, instant = false): void {
    const t = this.k.ctx.currentTime;
    const span = instant ? 0.05 : 3.2;
    for (const g of this.generators) {
      g.gain.gain.cancelScheduledValues(t);
      g.gain.gain.setValueAtTime(g.gain.gain.value, t);
      g.gain.gain.linearRampToValueAtTime(on ? 1 : 0, t + span);
      for (const { o, f } of g.oscs) {
        o.frequency.cancelScheduledValues(t);
        o.frequency.setValueAtTime(o.frequency.value, t);
        o.frequency.exponentialRampToValueAtTime(on ? f : f * 0.28, t + span);
      }
    }
  }

  /** A radio that transmits short garbled messages now and then. */
  addRadio(p: Vec3Like): void {
    const panner = spatialNode(this.k.ctx, this.dest, p, 2.5, 1.6);
    this.radios.push({ position: p, panner, next: 4 + Math.random() * 10 });
  }

  update(dt: number, now: number): void {
    this.time += dt;
    const t = this.time;
    const s = Math.min(1.4, this.speed / 8);
    const g = this.gust;
    const lvl = this.windLevel;
    this.rumbleGain.gain.setTargetAtTime((0.015 + 0.04 * s) * (0.8 + 0.5 * g) * lvl, now, 0.4);
    this.whooshGain.gain.setTargetAtTime((0.04 + 0.2 * s) * (0.65 + 0.7 * g) * lvl, now, 0.3);
    this.whooshFilter.frequency.setTargetAtTime(260 + 340 * s + 650 * g + 80 * Math.sin(t * 0.7), now, 0.4);
    this.whooshPan.pan.setTargetAtTime(Math.sin(t * 0.13) * 0.45, now, 0.5);
    const whistle = g > 0.15 ? Math.pow((g - 0.15) / 0.85, 1.4) : 0;
    this.whistleGain.gain.setTargetAtTime(whistle * 0.07 * Math.min(1, s + 0.3) * lvl, now, 0.25);
    this.whistleFilter.frequency.setTargetAtTime(1050 + 500 * g + 160 * Math.sin(t * 1.9) + 90 * Math.sin(t * 4.3), now, 0.12);

    for (const r of this.radios) {
      r.next -= dt;
      if (r.next <= 0) {
        r.next = 9 + Math.random() * 16;
        this.transmit(r.panner, now + 0.05);
      }
    }
  }

  /** Squelch, a few seconds of band-limited "voice", squelch tail. */
  private transmit(dest: AudioNode, at: number): void {
    const k = this.k;
    const ctx = k.ctx;
    click(k, dest, at, 1800, 0.05, 0.015);
    burst(k, dest, at + 0.01, { freq: 3500, q: 0.8, type: 'highpass', peak: 0.12, attack: 0.002, decay: 0.12, noise: 'white' });
    const len = 1.2 + Math.random() * 2;
    const start = at + 0.12;
    // Voice: a buzzy carrier gliding between syllable pitches, gated in syllables.
    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 1.6;
    const gate = ctx.createGain();
    gate.gain.setValueAtTime(0, start);
    let t = start;
    while (t < start + len) {
      const syl = 0.07 + Math.random() * 0.16;
      const on = Math.random() < 0.8 ? 0.06 + Math.random() * 0.06 : 0;
      carrier.frequency.setValueAtTime(130 + Math.random() * 90, t);
      gate.gain.setTargetAtTime(on, t, 0.012);
      gate.gain.setTargetAtTime(0, t + syl * 0.8, 0.015);
      bp.frequency.setValueAtTime(800 + Math.random() * 900, t);
      t += syl + (Math.random() < 0.15 ? 0.15 : 0.02);
    }
    gate.gain.setTargetAtTime(0, start + len, 0.02);
    carrier.connect(bp).connect(gate).connect(dest);
    carrier.start(start);
    carrier.stop(start + len + 0.2);
    // Static bed under the voice.
    burst(k, dest, start, { freq: 2400, q: 0.6, peak: 0.025, attack: 0.05, decay: len, noise: 'white' });
    click(k, dest, start + len + 0.05, 1500, 0.04, 0.015);
    burst(k, dest, start + len + 0.06, { freq: 3800, q: 0.8, type: 'highpass', peak: 0.09, attack: 0.002, decay: 0.25, noise: 'white' });
  }
}
