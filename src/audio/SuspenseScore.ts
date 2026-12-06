import type { SoundKit } from './SoundKit';
import { burst, midiToFreq, rng, tone } from './SoundKit';

/** Bar-length chords in D minor: i – bVI – iv – Vsus4 (unresolved). */
const CHORDS: ReadonlyArray<{ root: number; notes: number[]; bells: number[] }> = [
  { root: 38, notes: [38, 45, 53, 57], bells: [74, 77, 81, 69] }, // Dm
  { root: 34, notes: [34, 41, 50, 53], bells: [74, 77, 70, 82] }, // Bb
  { root: 31, notes: [43, 50, 55, 58], bells: [79, 74, 70, 82] }, // Gm
  { root: 33, notes: [33, 45, 50, 52], bells: [76, 81, 74, 75] }, // Asus4 (Eb = phrygian bite)
];
const BPM = 66;
const BEAT = 60 / BPM;
const BEATS_PER_CHORD = 16;
const LOOKAHEAD = 0.6;

/**
 * Procedural background score: light, sparse suspense that leans in as the
 * situation heats up. Intensity (0..1) comes from the game (alert phase,
 * detection, scope, capture) and is smoothed here — quick to rise, slow to
 * settle. Layers, from calm to tense:
 *  - a dark pad and sub drone on a slow D-minor progression (always),
 *  - sparse glassy bell notes echoing through a delay (calm moments),
 *  - a heartbeat pulse, then a ticking clock and a driving low ostinato,
 *  - high string-cluster swells and low tom hits at full alert,
 *  - a thin rising whine that tracks how close a guard is to spotting you.
 * Notes are scheduled slightly ahead on the audio clock, so frame hitches
 * do not disturb the timing.
 */
export class SuspenseScore {
  private readonly out: GainNode;
  private readonly padFilter: BiquadFilterNode;
  private readonly padBus: GainNode;
  private readonly sub: OscillatorNode;
  private readonly subGain: GainNode;
  private readonly delay: DelayNode;
  private readonly bellBus: GainNode;
  private readonly whineGain: GainNode;
  private readonly whineA: OscillatorNode;
  private readonly whineB: OscillatorNode;
  /** Resolution / failure voices bypass the score fade. */
  private readonly finale: BiquadFilterNode;
  private readonly rand = rng(2024);
  private intensity = 0.1;
  private target = 0.1;
  private detection = 0;
  private beat = 0;
  private nextBeatAt = 0;
  private running = false;
  private finished = false;
  private lastSwellChord = -1;

  constructor(private readonly k: SoundKit, dest: AudioNode, private readonly reverb: AudioNode) {
    const ctx = k.ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);

    // Pads: shared low-pass whose cutoff opens with intensity, plus a slow LFO.
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 380;
    this.padFilter.Q.value = 0.9;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 120;
    lfo.connect(lfoDepth).connect(this.padFilter.frequency);
    lfo.start();
    this.padBus = ctx.createGain();
    this.padBus.gain.value = 1;
    // Thin the very bottom so the pads stay clear on small speakers.
    const padHp = ctx.createBiquadFilter();
    padHp.type = 'highpass';
    padHp.frequency.value = 85;
    this.padBus.connect(padHp).connect(this.padFilter);
    this.padFilter.connect(this.out);
    const padSend = ctx.createGain();
    padSend.gain.value = 0.35;
    this.padFilter.connect(padSend).connect(reverb);

    this.sub = ctx.createOscillator();
    this.sub.type = 'sine';
    this.sub.frequency.value = midiToFreq(38);
    this.subGain = ctx.createGain();
    this.subGain.gain.value = 0.05;
    this.sub.connect(this.subGain).connect(this.out);
    this.sub.start();

    // Bells: dotted-eighth echo with dark feedback, mostly wet.
    this.bellBus = ctx.createGain();
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = BEAT * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.42;
    const fbFilter = ctx.createBiquadFilter();
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = 2200;
    this.bellBus.connect(this.out);
    this.bellBus.connect(this.delay);
    this.delay.connect(fbFilter).connect(fb).connect(this.delay);
    const delayOut = ctx.createGain();
    delayOut.gain.value = 0.55;
    fbFilter.connect(delayOut).connect(this.out);
    const bellSend = ctx.createGain();
    bellSend.gain.value = 0.8;
    this.bellBus.connect(bellSend).connect(reverb);
    delayOut.connect(reverb);

    this.finale = ctx.createBiquadFilter();
    this.finale.type = 'lowpass';
    this.finale.frequency.value = 1400;
    this.finale.connect(dest);
    this.finale.connect(reverb);

    // Detection whine: two close sines beating against each other.
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whineA = ctx.createOscillator();
    this.whineB = ctx.createOscillator();
    this.whineA.frequency.value = 880;
    this.whineB.frequency.value = 886;
    this.whineA.connect(this.whineGain);
    this.whineB.connect(this.whineGain);
    this.whineGain.connect(this.out);
    this.whineA.start();
    this.whineB.start();
  }

  get level(): number {
    return this.intensity;
  }

  /** Begin (or restart) the score at `now`. */
  start(now: number): void {
    this.finished = false;
    this.running = true;
    this.beat = 0;
    this.nextBeatAt = now + 0.1;
    this.lastSwellChord = -1;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(1, now + 3);
  }

  /** 0..1 how tense the situation is. */
  setTarget(intensity: number): void {
    this.target = Math.min(1, Math.max(0, intensity));
  }

  /** 0..1 how close a guard is to detecting the player. */
  setDetection(d: number): void {
    this.detection = Math.min(1, Math.max(0, d));
  }

  /** Mission complete: a D-major resolution, then the score fades out. */
  resolve(now: number): void {
    if (this.finished) return;
    this.finished = true;
    this.fadeOut(now, 7);
    for (const m of [38, 50, 54, 57, 62]) this.padVoice(this.finale, now + 0.2, midiToFreq(m), 2.5, 4, 0.02);
    [74, 78, 81, 86].forEach((m, i) => this.bell(now + 0.6 + i * 0.45, m, 0.07, this.finale));
  }

  /** Captured: a low hit and a dissonant cluster, then silence. */
  fail(now: number): void {
    if (this.finished) return;
    this.finished = true;
    this.fadeOut(now, 4);
    tone(this.k, this.finale, now, { freq: 70, endFreq: 30, peak: 0.5, decay: 2.2 });
    burst(this.k, this.finale, now, { freq: 200, type: 'lowpass', peak: 0.4, decay: 1.4 });
    for (const m of [62, 63, 68]) tone(this.k, this.reverb, now + 0.05, { freq: midiToFreq(m), type: 'sawtooth', peak: 0.025, attack: 0.02, decay: 2.5 });
  }

  private fadeOut(now: number, seconds: number): void {
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + seconds);
    this.whineGain.gain.setTargetAtTime(0, now, 0.2);
  }

  update(dt: number, now: number): void {
    // Smooth intensity: rise in ~2 s, settle over ~12 s.
    const rate = this.target > this.intensity ? 0.6 : 0.08;
    this.intensity += Math.sign(this.target - this.intensity) * Math.min(Math.abs(this.target - this.intensity), rate * dt);
    const i = this.intensity;
    this.padFilter.frequency.setTargetAtTime(520 + i * i * 1600, now, 0.5);
    this.subGain.gain.setTargetAtTime(0.012 + i * 0.018, now, 0.5);

    const d = this.finished ? 0 : this.detection;
    this.whineGain.gain.setTargetAtTime(d > 0.04 && i < 0.9 ? 0.006 + d * 0.022 : 0, now, 0.15);
    this.whineA.frequency.setTargetAtTime(700 + d * 700, now, 0.2);
    this.whineB.frequency.setTargetAtTime(704 + d * 712, now, 0.2);

    if (!this.running || this.finished) return;
    // After a stall (tab in background) skip ahead instead of catching up.
    if (now > this.nextBeatAt + 1) this.nextBeatAt = now + 0.05;
    while (this.nextBeatAt < now + LOOKAHEAD) {
      this.scheduleBeat(this.beat, this.nextBeatAt);
      this.beat++;
      this.nextBeatAt += BEAT;
    }
  }

  private scheduleBeat(beat: number, at: number): void {
    const i = this.intensity;
    const r = this.rand;
    const chordIndex = Math.floor(beat / BEATS_PER_CHORD) % CHORDS.length;
    const chord = CHORDS[chordIndex]!;
    const inChord = beat % BEATS_PER_CHORD;
    const inBar = beat % 4;

    if (inChord === 0) {
      const len = BEATS_PER_CHORD * BEAT;
      for (const m of chord.notes) this.padVoice(this.padBus, at, midiToFreq(m), 3.5, len + 0.5, 0.03);
      this.sub.frequency.setTargetAtTime(midiToFreq(chord.root), at, 1.2);
    }

    // High string cluster swell: tense moments, or now and then for colour.
    if (inChord === 4 && chordIndex !== this.lastSwellChord && (i > 0.45 || r() < 0.22)) {
      this.lastSwellChord = chordIndex;
      const top = chord.bells[0]!;
      for (const m of [top, top + 1, top + 5]) this.strings(at, midiToFreq(m), 0.006 + i * 0.012);
    }

    // Bells: sparse when calm, rarer when it gets busy.
    if (i < 0.85 && r() < (inBar === 0 ? 0.42 : 0.12) * (1 - i * 0.6)) {
      const m = chord.bells[Math.floor(r() * chord.bells.length)]!;
      this.bell(at + (r() < 0.3 ? BEAT * 0.5 : 0), m, 0.08);
      if (r() < 0.25) this.bell(at + BEAT * 1.5, m + 1, 0.055); // half-step sigh
    }

    // Heartbeat (lub-dub) once things are uneasy.
    if (i > 0.25 && i < 0.8 && inBar % 2 === 0) {
      const v = Math.min(1, (i - 0.25) / 0.3) * 0.22;
      this.thump(at, v);
      this.thump(at + 0.2, v * 0.6);
    }
    // Ticking clock on eighths.
    if (i > 0.4) {
      const v = Math.min(1, (i - 0.4) / 0.3) * 0.03;
      for (const off of [0, BEAT / 2]) {
        burst(this.k, this.out, at + off, { freq: off === 0 ? 5200 : 6400, q: 6, peak: v, attack: 0.001, decay: 0.03, noise: 'white' });
      }
    }
    // Driving low ostinato when hunted.
    if (i > 0.62) {
      const v = Math.min(1, (i - 0.62) / 0.25) * 0.09;
      const f = midiToFreq(chord.root + 12);
      for (const off of [0, BEAT / 2]) this.pluck(at + off, f, v * (off === 0 ? 1 : 0.7));
    }
    // Low toms at full alert.
    if (i > 0.85 && (inBar === 0 || inBar === 2)) {
      tone(this.k, this.out, at, { freq: 95, endFreq: 48, peak: 0.28, decay: 0.45 });
      if (inBar === 2) tone(this.k, this.out, at + BEAT * 0.5, { freq: 90, endFreq: 46, peak: 0.18, decay: 0.35 });
    }
  }

  private padVoice(dest: AudioNode, at: number, freq: number, attack: number, hold: number, peak: number): void {
    const ctx = this.k.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.setValueAtTime(peak, at + hold);
    g.gain.linearRampToValueAtTime(0, at + hold + 4);
    g.connect(dest);
    for (const det of [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(g);
      o.start(at);
      o.stop(at + hold + 4.1);
    }
  }

  private bell(at: number, midi: number, peak: number, dest: AudioNode = this.bellBus): void {
    const f = midiToFreq(midi);
    tone(this.k, dest, at, { freq: f, peak, attack: 0.004, decay: 2.8 });
    tone(this.k, dest, at, { freq: f * 2.76, peak: peak * 0.35, attack: 0.002, decay: 0.9 });
    tone(this.k, dest, at, { freq: f * 5.4, peak: peak * 0.12, attack: 0.001, decay: 0.3 });
  }

  private strings(at: number, freq: number, peak: number): void {
    const ctx = this.k.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.6 + Math.random();
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = freq * 0.004;
    vib.connect(vibDepth).connect(o.frequency);
    const g = ctx.createGain();
    const len = BEAT * 8;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + len * 0.45);
    g.gain.linearRampToValueAtTime(0, at + len);
    o.connect(g);
    g.connect(this.out);
    g.connect(this.reverb);
    o.start(at);
    vib.start(at);
    o.stop(at + len + 0.1);
    vib.stop(at + len + 0.1);
  }

  private thump(at: number, peak: number): void {
    tone(this.k, this.out, at, { freq: 62, endFreq: 38, peak, attack: 0.006, decay: 0.22 });
  }

  private pluck(at: number, freq: number, peak: number): void {
    const ctx = this.k.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(900 + this.intensity * 900, at);
    f.frequency.exponentialRampToValueAtTime(120, at + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.0005, at + 0.26);
    o.connect(f).connect(g).connect(this.out);
    o.start(at);
    o.stop(at + 0.3);
  }
}
