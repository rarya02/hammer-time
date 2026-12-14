import { CONTRACT_BAR, CONTRACT_DRONE, CONTRACT_LAYERS, CONTRACT_STEP, composeContractBar, type ContractEvent, type ContractLayer, type ContractVariant, type Tier } from './contractMusic';
import { BELL, GLASS, padNote, startDrone, struckNote, tick, type Drone } from './voices';

/**
 * Plays the score in contractMusic.ts through the Web Audio API, on the
 * instruments in voices.ts: the ones the title theme is played on. Like the
 * title's player it works on any audio context, including an offline one, so
 * the music can be rendered and measured without being heard.
 *
 * Every layer has two gains in a row: `mix` is its level in the mixer, and
 * `mode` is how much of it the run wants right now.
 *
 * Inside the layers sit the controls that follow the lock bit. They act on
 * sound that is already scheduled, so they are heard at once and not a bar
 * later. Three gates let through what a run adds, then the eighths, then the
 * sixteenths. And one slow signal, the strain, bends everything else as it
 * rises: the pitch of the tick, the drone's filter, the filter on the one
 * held note of a run, and how fast the thin tone at the top beats.
 */

/** How far the strain bends each thing it touches when the lock bit is at its flip. */
const BEND = {
  /** The thud of the tick, in cents: up a fifth, as in the title's draining window. */
  tick: 700,
  /** The dry click on the tick, in Hz. */
  click: 900,
  /** The drone's filter, in Hz. */
  drone: 230,
  /** The filter on the held note of a run, in Hz. */
  pad: 1300,
  /** One of the two sines of the held tone against the other, in cents. Their beating goes from slow to fast. */
  wire: 15,
};

/** How loud the one held note of a run is. It sits under the drone. */
const HELD_LEVEL = 0.06;

export interface Pressure {
  run: number;
  tight: number;
  edge: number;
  bright: number;
}

export class ContractPlayer {
  /** Everything the player makes, before the screen fade, the duck and the music volume. */
  readonly out: GainNode;
  readonly variant: ContractVariant;
  private readonly ac: BaseAudioContext;
  private readonly noise: AudioBuffer;
  private readonly mix = {} as Record<ContractLayer, GainNode>;
  private readonly mode = {} as Record<ContractLayer, GainNode>;
  private readonly melodyIn: GainNode;
  /** Chord tones that are only heard while a run is going. */
  private readonly padRun: GainNode;
  /** Where a strike of each tier goes. Tier 0 is always heard. */
  private readonly gates: Record<Tier, AudioNode>;
  private readonly gateOf: { run: GainNode; tight: GainNode; edge: GainNode };
  /** The strain, 0 to 1, and what it is scaled to for each thing it bends. Missing where the browser has no constant source. */
  private readonly strain: ConstantSourceNode | null;
  private readonly bend: Partial<Record<keyof typeof BEND, GainNode>> = {};
  private drone: Drone | null = null;
  private stopHeld: ((at: number) => void) | null = null;
  private bar = 0;
  private nextBarAt = 0;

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

    // A struck note rings on in an echo three steps behind, as the title's melody does. On The Wall it is longer and comes back more often.
    const echo = ac.createDelay(2);
    echo.delayTime.value = CONTRACT_STEP * (wall ? 6 : 3);
    const feedback = ac.createGain();
    feedback.gain.value = wall ? 0.5 : 0.36;
    const dark = ac.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 2000;
    const wet = ac.createGain();
    wet.gain.value = wall ? 0.6 : 0.5;
    this.melodyIn = ac.createGain();
    this.melodyIn.connect(this.mix.benchMelody);
    this.melodyIn.connect(echo);
    echo.connect(dark).connect(feedback).connect(echo);
    dark.connect(wet).connect(this.mix.benchMelody);

    const gate = (dest: AudioNode) => {
      const g = ac.createGain();
      g.gain.value = 0;
      g.connect(dest);
      return g;
    };
    this.padRun = gate(this.mix.benchPad);
    this.gateOf = { run: gate(this.mix.benchPulse), tight: gate(this.mix.benchTension), edge: gate(this.mix.benchTension) };
    this.gates = { 0: this.mix.benchPulse, 1: this.gateOf.run, 2: this.gateOf.tight, 3: this.gateOf.edge };

    let strain: ConstantSourceNode | null = null;
    try {
      strain = ac.createConstantSource();
      strain.offset.value = 0;
      for (const key of Object.keys(BEND) as (keyof typeof BEND)[]) {
        const g = ac.createGain();
        g.gain.value = BEND[key];
        strain.connect(g);
        this.bend[key] = g;
      }
    } catch {
      // Without it the piece still plays. It only stops bending.
      strain = null;
    }
    this.strain = strain;
  }

  get running(): boolean {
    return this.drone !== null;
  }

  /** Begin the piece from its first bar. `under` is the length of the crossfade it starts under, or 0 when it starts out of silence. */
  start(at: number, under = 0): void {
    if (this.drone) return;
    this.bar = 0;
    this.nextBarAt = at;
    this.strain?.start(at);
    this.drone = startDrone(this.ac, at, this.mix.benchDrone, CONTRACT_DRONE, this.bend.drone, under);
    this.startHeld(at);
  }

  /** Schedule every bar that starts before `until`. Call it often with a time a little ahead of now. */
  schedule(until: number): void {
    if (!this.drone) return;
    while (this.nextBarAt < until) {
      for (const e of composeContractBar(this.variant, this.bar)) this.play(e, this.nextBarAt);
      this.bar++;
      this.nextBarAt += CONTRACT_BAR;
    }
  }

  stop(at: number): void {
    this.drone?.stop(at);
    this.drone = null;
    this.stopHeld?.(at);
    this.stopHeld = null;
    try {
      this.strain?.stop(at);
    } catch {
      // ignore
    }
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
   * How hard the run is pressing: whether what a run adds is let through, how
   * far the pulse has divided, and how far everything is bent. It lets go as
   * fast as it takes hold, so a refresh is heard the moment it lands.
   */
  setPressure(p: Pressure, timeConstant = 0.2): void {
    const t = this.ac.currentTime;
    this.gateOf.run.gain.setTargetAtTime(p.run, t, Math.min(timeConstant, 0.08));
    this.padRun.gain.setTargetAtTime(p.run, t, Math.max(timeConstant, 0.6));
    this.gateOf.tight.gain.setTargetAtTime(p.tight, t, timeConstant);
    this.gateOf.edge.gain.setTargetAtTime(p.edge, t, timeConstant);
    this.strain?.offset.setTargetAtTime(p.bright, t, timeConstant);
  }

  /**
   * The end of a run. A win is struck notes climbing the home chord, with the
   * chord swelling in under it: the one chord in the piece. A failure is a low note falling an octave and
   * going out.
   */
  resolve(kind: 'won' | 'failed', at: number): void {
    const ac = this.ac;
    const dest = this.mix.benchResolve;
    if (kind === 'failed') {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(110, at);
      o.frequency.exponentialRampToValueAtTime(55, at + 1.2);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(700, at);
      lp.frequency.exponentialRampToValueAtTime(90, at + 1.4);
      const g = ac.createGain();
      // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
      g.gain.value = 0;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.8);
      o.connect(lp).connect(g).connect(dest);
      o.start(at);
      o.stop(at + 1.9);
      return;
    }
    // Each variant comes home its own way: A major after all that minor, C major for the defense, and bare fifths on The Wall.
    // Semitones above A2: the chord that swells in, and the notes that climb it.
    const homes: Record<ContractVariant, { chord: number[]; climb: number[] }> = {
      attack: { chord: [0, 7, 16], climb: [19, 24, 28, 31, 36] },
      defend: { chord: [3, 10, 19], climb: [15, 19, 22, 27, 31] },
      wall: { chord: [0, 7, 12], climb: [19, 24, 31] },
    };
    const home = homes[this.variant];
    const wall = this.variant === 'wall';
    const gap = CONTRACT_STEP * (wall ? 4 : 2);
    for (const s of home.chord) padNote(ac, at, 110 * 2 ** (s / 12), 1.6, 0.045, dest, { saw: wall ? 0 : 0.3, cutoff: wall ? 700 : 1100 });
    home.climb.forEach((s, i) => {
      const last = i === home.climb.length - 1;
      struckNote(ac, at + 0.1 + i * gap, 110 * 2 ** (s / 12), last ? 3 : 1.4, 0.07 * (0.7 + (0.3 * i) / home.climb.length), dest, wall ? BELL : GLASS);
    });
  }

  /**
   * The thin held tone at the top of the tension: two sines a hair apart, so
   * they beat. The strain pulls them further apart, and the beating quickens.
   * It is only heard through the gate of the sixteenths, near the flip.
   */
  private startHeld(at: number): void {
    const ac = this.ac;
    // The fifth of the key, and on The Wall the fifth above that.
    const freq = this.variant === 'wall' ? 987.77 : 659.26;
    const level = ac.createGain();
    level.gain.value = 0.014;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    lp.connect(level).connect(this.gateOf.edge);
    const oscs = [0, 2].map((cents, i) => {
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      o.detune.value = cents;
      if (i === 1) this.bend.wire?.connect(o.detune);
      o.connect(lp);
      o.start(at);
      return o;
    });
    this.stopHeld = (t) => {
      for (const o of oscs) o.stop(t);
      window.setTimeout(() => level.disconnect(), Math.max(0, (t - ac.currentTime) * 1000) + 200);
    };
  }

  private play(e: ContractEvent, barAt: number): void {
    const t = barAt + e.at;
    const wall = this.variant === 'wall';
    switch (e.kind) {
      case 'drone':
        this.drone?.cutoff.setTargetAtTime(e.cutoff, t, 3);
        this.drone?.fifth.setTargetAtTime(0.03 * e.fifth, t, 3);
        break;
      case 'pad':
        // The one held note of a run. The Wall's is hollow: no saw in it, and a lower filter.
        padNote(this.ac, t, e.freq, e.dur, HELD_LEVEL * e.gain, this.padRun, { saw: wall ? 0 : 0.3, cutoff: wall ? 700 : 900, open: this.bend.pad });
        break;
      case 'note':
        struckNote(this.ac, t, e.freq, e.dur, (wall ? 0.085 : 0.1) * e.gain, this.melodyIn, wall ? BELL : GLASS);
        break;
      case 'tick':
        tick(this.ac, this.noise, t, this.gates[e.tier], { high: e.high, drain: 0, level: 0.19 * e.gain, bend: this.bend.tick, clickBend: this.bend.click });
        break;
    }
  }
}
