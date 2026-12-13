import { CONTRACT_LAYERS, composeContractBar, type ContractEvent, type ContractLayer, type ContractVariant } from './contractMusic';
import { BAR, STEP } from './music';

/**
 * Plays the score in contractMusic.ts through the Web Audio API. Like the
 * title theme's player it works on any audio context, including an offline
 * one, so the music can be rendered and measured without being heard.
 *
 * Every layer has two gains in a row: `mix` is its level in the mixer, and
 * `mode` is how much of it the run wants right now. The tension layer is
 * partly held notes that never stop, so it can follow the lock bit from one
 * instant to the next instead of waiting for the next bar.
 */

interface Voice {
  /** The two held notes of the tension, and the note that grinds against them. */
  held: [number, number];
  edge: number;
  /** The low note under the bed. */
  drone: number;
}

const D4 = 293.665;
const VOICES: Record<ContractVariant, Voice> = {
  // A and D, with E flat pressing down on the D.
  attack: { held: [D4 * 1.5, D4 * 2], edge: D4 * 2 * 2 ** (1 / 12), drone: D4 / 4 },
  // The same two notes, and a whole tone above instead of a semitone: strain, not alarm.
  defend: { held: [D4 * 1.5, D4 * 2], edge: D4 * 2 * 2 ** (2 / 12), drone: (D4 / 4) * 2 ** (3 / 12) },
  // An octave up, with a semitone above the fifth.
  wall: { held: [D4 * 3, D4 * 4.5], edge: D4 * 3 * 2 ** (1 / 12), drone: D4 / 4 },
};

export class ContractPlayer {
  /** Everything the player makes, before the screen fade, the duck and the music volume. */
  readonly out: GainNode;
  readonly variant: ContractVariant;
  private readonly ac: BaseAudioContext;
  private readonly noise: AudioBuffer;
  private readonly mix = {} as Record<ContractLayer, GainNode>;
  private readonly mode = {} as Record<ContractLayer, GainNode>;
  private readonly pulseIn: GainNode;
  private readonly tickEdge: GainNode;
  private bar = 0;
  private nextBarAt = 0;
  private held: { edge: AudioParam; tremolo: AudioParam; cutoff: AudioParam; stop: (at: number) => void } | null = null;

  constructor(ac: BaseAudioContext, noise: AudioBuffer, levels: Record<ContractLayer, number>, variant: ContractVariant) {
    this.ac = ac;
    this.noise = noise;
    this.variant = variant;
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
    // The plucks ring on in an echo. On The Wall it is longer and comes back more often.
    const echo = ac.createDelay(2);
    echo.delayTime.value = STEP * (variant === 'wall' ? 6 : 3);
    const feedback = ac.createGain();
    feedback.gain.value = variant === 'wall' ? 0.5 : 0.3;
    const dark = ac.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = variant === 'wall' ? 2600 : 1800;
    const wet = ac.createGain();
    wet.gain.value = variant === 'wall' ? 0.6 : 0.4;
    this.pulseIn = ac.createGain();
    this.pulseIn.connect(this.mix.benchPulse);
    this.pulseIn.connect(echo);
    echo.connect(dark).connect(feedback).connect(echo);
    dark.connect(wet).connect(this.mix.benchPulse);
    // The ticks between the ticks have a gain of their own: they arrive only near the flip.
    this.tickEdge = ac.createGain();
    this.tickEdge.gain.value = 0;
    this.tickEdge.connect(this.mix.benchTension);
  }

  get running(): boolean {
    return this.held !== null;
  }

  /** Begin from the first bar. */
  start(at: number): void {
    if (this.held) return;
    this.bar = 0;
    this.nextBarAt = at;
    this.startHeld(at);
  }

  /** Schedule every bar that starts before `until`. Call it often with a time a little ahead of now. */
  schedule(until: number): void {
    if (!this.held) return;
    while (this.nextBarAt < until) {
      for (const e of composeContractBar(this.variant, this.bar)) this.play(e, this.nextBarAt);
      this.bar++;
      this.nextBarAt += BAR;
    }
  }

  stop(at: number): void {
    this.held?.stop(at);
    this.held = null;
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

  /** How hard the tension presses: the grinding note and the extra ticks, and how fast the held notes tremble. */
  setPressure(edge: number, tremoloHz: number, timeConstant = 0.25): void {
    if (!this.held) return;
    const t = this.ac.currentTime;
    this.held.edge.setTargetAtTime(0.5 * edge, t, timeConstant);
    this.tickEdge.gain.setTargetAtTime(edge, t, timeConstant);
    this.held.tremolo.setTargetAtTime(tremoloHz, t, timeConstant);
    this.held.cutoff.setTargetAtTime(900 + 1500 * edge, t, timeConstant);
  }

  /**
   * The end of a run. A win resolves: the chord a step below home, then home.
   * A failure is one low note falling away into nothing.
   */
  resolve(kind: 'won' | 'failed', at: number): void {
    const ac = this.ac;
    const dest = this.mix.benchResolve;
    const swell = (freq: number, t: number, attack: number, hold: number, release: number, level: number, cutoff: number) => {
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + attack);
      g.gain.setValueAtTime(level, t + attack + hold);
      g.gain.linearRampToValueAtTime(0, t + attack + hold + release);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      lp.connect(g).connect(dest);
      for (const [type, ratio, amount] of [['triangle', 1, 1], ['sawtooth', 1.003, 0.22]] as [OscillatorType, number, number][]) {
        const o = ac.createOscillator();
        o.type = type;
        o.frequency.value = freq * ratio;
        const og = ac.createGain();
        og.gain.value = amount;
        o.connect(og).connect(lp);
        o.start(t);
        o.stop(t + attack + hold + release + 0.05);
      }
    };
    if (kind === 'failed') {
      // Down a fourth and out.
      const o = ac.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(110, at);
      o.frequency.exponentialRampToValueAtTime(73.4, at + 1.6);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 500;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.1, at + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 2.4);
      o.connect(lp).connect(g).connect(dest);
      o.start(at);
      o.stop(at + 2.5);
      return;
    }
    const c = D4 * 2 ** (-2 / 12);
    // Each variant comes home its own way: C to D minor, B flat to F, and bare fifths on The Wall.
    const first: Record<ContractVariant, number[]> = {
      attack: [c / 2, (c / 2) * 1.5, D4, c * 1.5],
      defend: [(D4 / 2) * 2 ** (-4 / 12), (D4 / 2) * 2 ** (3 / 12), D4, D4 * 2 ** (3 / 12)],
      wall: [c, c * 1.5, D4 * 2],
    };
    const home: Record<ContractVariant, number[]> = {
      attack: [D4 / 2, (D4 / 2) * 1.5, D4 * 2 ** (2 / 12), D4 * 2 ** (3 / 12), D4 * 1.5],
      defend: [(D4 / 4) * 2 ** (3 / 12), (D4 / 2) * 2 ** (3 / 12), D4 * 2 ** (-2 / 12), D4 * 2 ** (3 / 12), D4 * 2 ** (7 / 12)],
      wall: [D4, D4 * 1.5, D4 * 2 * 2 ** (2 / 12)],
    };
    const cutoff = this.variant === 'wall' ? 2400 : 1500;
    for (const f of first[this.variant]) swell(f, at + 0.15, 0.5, 1.2, 1.4, 0.034, cutoff);
    for (const f of home[this.variant]) swell(f, at + 1.9, 0.9, 1.6, 2.6, 0.034, cutoff);
  }

  /** What never stops while the music plays: a low note under the bed, and the held notes of the tension. */
  private startHeld(at: number): void {
    const ac = this.ac;
    const voice = VOICES[this.variant];
    const all: (OscillatorNode | AudioBufferSourceNode)[] = [];
    const osc = (type: OscillatorType, freq: number): OscillatorNode => {
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      all.push(o);
      return o;
    };

    // The drone, in the bed. Quieter and purer than the title's.
    const rise = ac.createGain();
    rise.gain.setValueAtTime(0, at);
    rise.gain.linearRampToValueAtTime(1, at + 3);
    rise.connect(this.mix.benchPad);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = this.variant === 'wall' ? 140 : 200;
    const body = ac.createGain();
    body.gain.value = this.variant === 'wall' ? 0.045 : 0.06;
    lp.connect(body).connect(rise);
    osc('sawtooth', voice.drone).connect(lp);
    osc('sawtooth', voice.drone * 1.004).connect(lp);
    const sub = ac.createGain();
    sub.gain.value = 0.03;
    osc('sine', voice.drone / 2).connect(sub).connect(rise);
    if (this.variant === 'wall') {
      // A high pair of sines a hair apart, beating slowly: the cold.
      const air = ac.createGain();
      air.gain.value = 0.008;
      osc('sine', D4 * 4).connect(air);
      osc('sine', D4 * 4 * 1.0012).connect(air);
      air.connect(rise);
    }

    // The tension: two held notes through a band, trembling.
    const band = ac.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.9;
    band.frequency.value = 900;
    const tremble = ac.createGain();
    tremble.gain.value = 0.6;
    const lfo = osc('sine', 3);
    const depth = ac.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth).connect(tremble.gain);
    const heldGain = ac.createGain();
    heldGain.gain.value = 0.05;
    for (const f of voice.held) {
      osc('sawtooth', f).connect(heldGain);
      osc('sawtooth', f * 1.005).connect(heldGain);
    }
    heldGain.connect(band);
    const edgeGain = ac.createGain();
    edgeGain.gain.value = 0;
    const edgeBody = ac.createGain();
    edgeBody.gain.value = 0.06;
    osc('sawtooth', voice.edge).connect(edgeBody);
    osc('triangle', voice.edge * 0.997).connect(edgeBody);
    edgeBody.connect(edgeGain).connect(band);
    band.connect(tremble).connect(this.mix.benchTension);

    for (const o of all) o.start(at);
    this.held = {
      edge: edgeGain.gain,
      tremolo: lfo.frequency,
      cutoff: band.frequency,
      stop: (t) => {
        for (const o of all) o.stop(t);
        globalThis.setTimeout(() => {
          try {
            rise.disconnect();
            tremble.disconnect();
          } catch {
            // ignore
          }
        }, Math.max(0, (t - ac.currentTime) * 1000) + 200);
      },
    };
  }

  private play(e: ContractEvent, barAt: number): void {
    const ac = this.ac;
    const t = barAt + e.at;
    const wall = this.variant === 'wall';
    const defend = this.variant === 'defend';
    switch (e.kind) {
      case 'pad': {
        // A slow swell that overlaps the next chord.
        const attack = wall ? 2.6 : 2;
        const release = wall ? 3.4 : 2.6;
        const level = (wall ? 0.022 : 0.032) * e.gain;
        const g = ac.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level, t + attack);
        g.gain.setValueAtTime(level, t + e.dur);
        g.gain.linearRampToValueAtTime(0, t + e.dur + release);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = wall ? 2200 : defend ? 1000 : 800;
        lp.connect(g).connect(this.mix.benchPad);
        // Act 1 has a little grit in it, Act 2 is rounder, The Wall is close to a pure tone.
        const parts: [OscillatorType, number, number][] = wall
          ? [['sine', 1, 1], ['sine', 2.001, 0.12]]
          : defend
            ? [['triangle', 1, 1], ['sine', 2, 0.18]]
            : [['triangle', 1, 1], ['sawtooth', 1.003, 0.25]];
        for (const [type, ratio, amount] of parts) {
          const o = ac.createOscillator();
          o.type = type;
          o.frequency.value = e.freq * ratio;
          const og = ac.createGain();
          og.gain.value = amount;
          o.connect(og).connect(lp);
          o.start(t);
          o.stop(t + e.dur + release + 0.05);
        }
        break;
      }
      case 'pluck': {
        // Act 1: a damped string. Act 2: a soft mallet. The Wall: a small bell that rings for a long time.
        const dur = wall ? 2.8 : defend ? 0.9 : 0.5;
        const level = (wall ? 0.05 : 0.07) * e.gain;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        g.connect(this.pulseIn);
        const parts: [OscillatorType, number, number][] = wall
          ? [['sine', 1, 1], ['sine', 2.76, 0.18], ['sine', 5.4, 0.05]]
          : defend
            ? [['sine', 1, 1], ['sine', 2, 0.25], ['triangle', 1.001, 0.2]]
            : [['triangle', 1, 1], ['sine', 1, 0.5], ['sine', 3, 0.06]];
        for (const [type, ratio, amount] of parts) {
          const o = ac.createOscillator();
          o.type = type;
          o.frequency.value = e.freq * ratio;
          const og = ac.createGain();
          og.gain.value = amount;
          o.connect(og).connect(g);
          o.start(t);
          o.stop(t + dur + 0.05);
        }
        break;
      }
      case 'bass': {
        const dur = Math.max(0.2, e.dur * (wall ? 1 : 0.9));
        const level = (wall ? 0.2 : 0.15) * e.gain;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + (wall ? 0.05 : 0.012));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 1.2;
        lp.frequency.setValueAtTime(wall ? 220 : defend ? 420 : 620, t);
        lp.frequency.exponentialRampToValueAtTime(wall ? 120 : 180, t + dur);
        lp.connect(g).connect(this.mix.benchBass);
        const o = ac.createOscillator();
        o.type = wall ? 'sine' : defend ? 'triangle' : 'sawtooth';
        o.frequency.value = e.freq;
        o.connect(lp);
        const sub = ac.createOscillator();
        sub.type = 'sine';
        sub.frequency.value = e.freq;
        const sg = ac.createGain();
        sg.gain.value = 0.6;
        sub.connect(sg).connect(g);
        for (const x of [o, sub]) {
          x.start(t);
          x.stop(t + dur + 0.05);
        }
        break;
      }
      case 'tick': {
        // A clock: a dry click, duller on The Wall.
        const src = ac.createBufferSource();
        src.buffer = this.noise;
        src.loop = true;
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2.5;
        bp.frequency.value = (wall ? 2600 : 4600) * (e.edge ? 1.25 : 1);
        const g = ac.createGain();
        const level = 0.05 * e.gain;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
        src.connect(bp).connect(g).connect(e.edge ? this.tickEdge : this.mix.benchTension);
        src.start(t, (t * 0.41) % 0.5);
        src.stop(t + 0.06);
        break;
      }
    }
  }
}
