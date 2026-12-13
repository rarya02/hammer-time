import { CONTRACT_BAR, CONTRACT_LAYERS, CONTRACT_STEP, composeContractBar, type ContractEvent, type ContractLayer, type ContractVariant } from './contractMusic';

/**
 * Plays the score in contractMusic.ts through the Web Audio API. Like the
 * title theme's player it works on any audio context, including an offline
 * one, so the music can be rendered and measured without being heard.
 *
 * None of its instruments is one of the title theme's. There is no drone and
 * nothing is held: a bass that is a filtered saw wave with a hard gate, a
 * kick that is a falling sine, clicks cut out of noise, and a lead that is a
 * square wave plucked through a closing filter into an echo.
 *
 * Every layer has two gains in a row: `mix` is its level in the mixer, and
 * `mode` is how much of it the run wants right now. Three more gates sit
 * inside the layers and move at once, without waiting for the next bar: one
 * for the notes that only belong to a run, one for the edge of the tension,
 * and a filter that opens the bass as the lock bit leaks.
 */

const E4 = 329.628;

export class ContractPlayer {
  /** Everything the player makes, before the screen fade, the duck and the music volume. */
  readonly out: GainNode;
  readonly variant: ContractVariant;
  private readonly ac: BaseAudioContext;
  private readonly noise: AudioBuffer;
  private readonly mix = {} as Record<ContractLayer, GainNode>;
  private readonly mode = {} as Record<ContractLayer, GainNode>;
  /** The bass, before its own filter. */
  private readonly bassIn: GainNode;
  private readonly bassTone: BiquadFilterNode;
  /** Bass notes and clicks that are only heard while a run is going. */
  private readonly bassRun: GainNode;
  private readonly clickRun: GainNode;
  private readonly leadIn: GainNode;
  private readonly edge: GainNode;
  private bar = 0;
  private nextBarAt = 0;
  private on = false;

  constructor(ac: BaseAudioContext, noise: AudioBuffer, levels: Record<ContractLayer, number>, variant: ContractVariant) {
    this.ac = ac;
    this.noise = noise;
    this.variant = variant;
    const wall = variant === 'wall';
    this.out = ac.createGain();
    for (const layer of CONTRACT_LAYERS) {
      const mix = ac.createGain();
      mix.gain.value = levels[layer];
      const mode = ac.createGain();
      // Nothing is heard until the first mix is applied.
      mode.gain.value = 0;
      mix.connect(mode).connect(this.out);
      this.mix[layer] = mix;
      this.mode[layer] = mode;
    }

    // The bass goes through one filter of its own, which opens as the lock bit leaks.
    this.bassTone = ac.createBiquadFilter();
    this.bassTone.type = 'lowpass';
    this.bassTone.Q.value = 1.4;
    this.bassTone.frequency.value = wall ? 420 : 620;
    this.bassIn = ac.createGain();
    this.bassIn.connect(this.bassTone).connect(this.mix.benchBass);
    this.bassRun = ac.createGain();
    this.bassRun.gain.value = 0;
    this.bassRun.connect(this.bassIn);

    this.clickRun = ac.createGain();
    this.clickRun.gain.value = 0;
    this.clickRun.connect(this.mix.benchClick);

    // The lead rings on in an echo three sixteenths long. On The Wall it is longer and comes back more often.
    const echo = ac.createDelay(2);
    echo.delayTime.value = CONTRACT_STEP * (wall ? 6 : 3);
    const feedback = ac.createGain();
    feedback.gain.value = wall ? 0.55 : 0.35;
    const dark = ac.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = wall ? 3200 : 2400;
    const wet = ac.createGain();
    wet.gain.value = wall ? 0.6 : 0.4;
    this.leadIn = ac.createGain();
    this.leadIn.connect(this.mix.benchLead);
    this.leadIn.connect(echo);
    echo.connect(dark).connect(feedback).connect(echo);
    dark.connect(wet).connect(this.mix.benchLead);

    // The edge of the tension has a gain of its own: it arrives only near the flip.
    this.edge = ac.createGain();
    this.edge.gain.value = 0;
    this.edge.connect(this.mix.benchTension);
  }

  get running(): boolean {
    return this.on;
  }

  /** Begin from the first bar. */
  start(at: number): void {
    if (this.on) return;
    this.on = true;
    this.bar = 0;
    this.nextBarAt = at;
  }

  /** Schedule every bar that starts before `until`. Call it often with a time a little ahead of now. */
  schedule(until: number): void {
    if (!this.on) return;
    while (this.nextBarAt < until) {
      for (const e of composeContractBar(this.variant, this.bar)) this.play(e, this.nextBarAt);
      this.bar++;
      this.nextBarAt += CONTRACT_BAR;
    }
  }

  /** Stop composing. Notes already scheduled are short, and the deck's own fade covers them. */
  stop(_at: number): void {
    this.on = false;
  }

  setMix(layer: ContractLayer, value: number): void {
    this.mix[layer].gain.setTargetAtTime(value, this.ac.currentTime, 0.03);
  }

  /** How much of a layer the run wants, 0 to 1. */
  setMode(layer: ContractLayer, value: number, timeConstant = 0.3): void {
    const g = this.mode[layer].gain;
    const t = this.ac.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(value, t, timeConstant);
  }

  /**
   * How hard the run is pressing: whether the notes of a run are let through,
   * how much of the tension's edge is heard, and how far the bass is opened.
   */
  setPressure(run: number, edge: number, bright: number, timeConstant = 0.2): void {
    const t = this.ac.currentTime;
    this.bassRun.gain.setTargetAtTime(run, t, Math.min(timeConstant, 0.08));
    this.clickRun.gain.setTargetAtTime(run, t, Math.min(timeConstant, 0.08));
    this.edge.gain.setTargetAtTime(edge, t, timeConstant);
    const base = this.variant === 'wall' ? 420 : 620;
    this.bassTone.frequency.setTargetAtTime(base + (this.variant === 'wall' ? 900 : 2200) * bright, t, timeConstant);
  }

  /**
   * The end of a run. A win is the lead running up the home chord and
   * ringing there. A failure is the bass falling an octave and going out.
   */
  resolve(kind: 'won' | 'failed', at: number): void {
    const ac = this.ac;
    const dest = this.mix.benchResolve;
    if (kind === 'failed') {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(82.4, at);
      o.frequency.exponentialRampToValueAtTime(41.2, at + 1.2);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(700, at);
      lp.frequency.exponentialRampToValueAtTime(90, at + 1.4);
      const g = this.quiet();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.8);
      o.connect(lp).connect(g).connect(dest);
      o.start(at);
      o.stop(at + 1.9);
      return;
    }
    // Each variant comes home its own way: E minor seventh, G major, and bare fifths on The Wall.
    const runs: Record<ContractVariant, number[]> = {
      attack: [-12, -5, 0, 3, 7, 10, 12],
      defend: [-9, -2, 3, 7, 10, 15],
      wall: [0, 7, 12, 19],
    };
    const semis = runs[this.variant];
    const gap = this.variant === 'wall' ? CONTRACT_STEP * 3 : CONTRACT_STEP * 1.5;
    semis.forEach((s, i) => {
      const last = i === semis.length - 1;
      this.pluck(E4 * 2 ** (s / 12), at + 0.1 + i * gap, last ? 2.6 : 0.9, 0.05 * (0.7 + (0.3 * i) / semis.length), dest);
    });
    // And the home note stays a while under it, soft.
    const home = E4 * 2 ** (semis[0] / 12);
    const t = at + 0.1 + semis.length * gap;
    const g = this.quiet();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    const o = ac.createOscillator();
    o.type = 'triangle';
    o.frequency.value = home;
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + 2.9);
  }

  /** One plucked note: a square wave and its octave through a filter that snaps shut. */
  private pluck(freq: number, t: number, dur: number, level: number, dest: AudioNode): void {
    const ac = this.ac;
    const wall = this.variant === 'wall';
    const defend = this.variant === 'defend';
    const g = this.quiet();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = wall ? 0.7 : 3;
    lp.frequency.setValueAtTime(Math.min(9000, freq * (wall ? 3 : 8)), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(300, freq * (wall ? 1.5 : 1.2)), t + Math.min(dur, wall ? 0.8 : 0.16));
    lp.connect(g).connect(dest);
    // Act 1: a hard square. Act 2: rounder. The Wall: close to a bell.
    const parts: [OscillatorType, number, number][] = wall
      ? [['sine', 1, 1], ['sine', 2.76, 0.2], ['sine', 5.4, 0.06]]
      : defend
        ? [['square', 1, 0.5], ['triangle', 1, 0.7], ['triangle', 2, 0.15]]
        : [['square', 1, 0.8], ['square', 2.005, 0.22]];
    for (const [type, ratio, amount] of parts) {
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.value = freq * ratio;
      const og = ac.createGain();
      og.gain.value = amount;
      o.connect(og).connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /**
   * A gain for an envelope. It starts silent: left at its default of 1, the
   * sample before the envelope begins gets through at full level, as a pop.
   */
  private quiet(): GainNode {
    const g = this.ac.createGain();
    g.gain.value = 0.0001;
    return g;
  }

  /** A burst of noise through a filter: every click in the piece. */
  private burst(t: number, type: BiquadFilterType, freq: number, q: number, level: number, dur: number, dest: AudioNode): void {
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.value = freq;
    const g = this.quiet();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, (t * 0.41) % 0.5);
    src.stop(t + dur + 0.02);
  }

  private play(e: ContractEvent, barAt: number): void {
    const ac = this.ac;
    const t = barAt + e.at;
    const wall = this.variant === 'wall';
    const defend = this.variant === 'defend';
    switch (e.kind) {
      case 'bass': {
        // Tight: a hard start, and cut off before the next step unless the note is written long.
        const dur = Math.max(0.07, e.dur * (wall ? 0.95 : 0.8));
        const level = (wall ? 0.15 : 0.13) * e.gain;
        const g = this.quiet();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.005);
        g.gain.setValueAtTime(level, t + dur * 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        g.connect(e.run ? this.bassRun : this.bassIn);
        const parts: [OscillatorType, number, number][] = wall ? [['triangle', 1, 1], ['sine', 0.5, 0.5]] : defend ? [['sawtooth', 1, 0.6], ['triangle', 1, 0.6]] : [['sawtooth', 1, 0.8], ['square', 0.5, 0.3]];
        for (const [type, ratio, amount] of parts) {
          const o = ac.createOscillator();
          o.type = type;
          o.frequency.value = e.freq * ratio;
          const og = ac.createGain();
          og.gain.value = amount;
          o.connect(og).connect(g);
          o.start(t);
          o.stop(t + dur + 0.03);
        }
        break;
      }
      case 'kick': {
        // A sine that falls fast: more of a thump than a boom, so it stays out of the way of the hammer.
        const dur = wall ? 0.32 : 0.2;
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(wall ? 110 : 150, t);
        o.frequency.exponentialRampToValueAtTime(wall ? 38 : 46, t + 0.09);
        const g = this.quiet();
        const level = 0.24 * e.gain;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(this.mix.benchKick);
        o.start(t);
        o.stop(t + dur + 0.03);
        break;
      }
      case 'click': {
        const dest = e.run ? this.clickRun : this.mix.benchClick;
        if (e.tone === 'hat') this.burst(t, 'highpass', wall ? 5200 : 7400, 0.8, 0.11 * e.gain, wall ? 0.05 : 0.03, dest);
        else {
          // A rim: a knock with a pitch in it.
          this.burst(t, 'bandpass', wall ? 1300 : 1900, 3, 0.16 * e.gain, 0.045, dest);
          const o = ac.createOscillator();
          o.type = 'triangle';
          o.frequency.value = wall ? 330 : 440;
          const g = this.quiet();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.05 * e.gain, t + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
          o.connect(g).connect(dest);
          o.start(t);
          o.stop(t + 0.05);
        }
        break;
      }
      case 'lead':
        this.pluck(e.freq, t, wall ? 1.6 : defend ? 0.34 : 0.22, (wall ? 0.095 : 0.105) * e.gain, this.leadIn);
        break;
      case 'pulse': {
        // A short, thin blip on one note, like a counter.
        const dur = 0.07;
        const o = ac.createOscillator();
        o.type = 'square';
        o.frequency.value = e.freq;
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2;
        bp.frequency.value = e.freq * 1.5;
        const g = this.quiet();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.15 * e.gain, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(bp).connect(g).connect(e.edge ? this.edge : this.mix.benchTension);
        o.start(t);
        o.stop(t + dur + 0.02);
        break;
      }
      case 'tock':
        this.burst(t, 'bandpass', wall ? 3000 : 5200, 2.5, 0.15 * e.gain, 0.025, e.edge ? this.edge : this.mix.benchTension);
        break;
    }
  }
}
