/**
 * The instruments of the soundtrack. The title theme and the contract music
 * are two pieces played on the same four: a drone, held chords, a struck
 * glass tone and the soft tick of a hammer across the room. Each is a
 * function of an audio context and a time, so it works on an offline context
 * as well, and a piece can be rendered and measured without being heard.
 *
 * Some take an optional `bend`: a node whose output is added to one of the
 * voice's own controls. That is how the contract music leans on a note that
 * is already sounding, the moment the lock bit moves.
 */

export interface DroneSpec {
  /** The low note the two saws sit on, in Hz. */
  root: number;
  /** The sine under it. */
  sub: number;
  /** The fifth above, which comes and goes. */
  fifth: number;
}

export interface Drone {
  /** Where the slow filter over the saws sits. */
  cutoff: AudioParam;
  /** How much of the fifth is heard. */
  fifth: AudioParam;
  stop: (at: number) => void;
}

/** Seconds a drone takes to come up out of silence when a piece opens with nothing before it. */
const DRONE_RISE = 4;
/** And when the piece is crossfaded in over another: all but at once, since the fader is what brings it in. */
const DRONE_RISE_UNDER_FADE = 0.2;
/** How far apart the two saws are tuned. They drift in and out of step every few seconds, and the drone breathes. */
const DRONE_DETUNE = 0.0035;

/**
 * A drone for as long as the music runs: two detuned saws through a slow
 * filter, a sub, and a fifth that comes and goes.
 *
 * `under` is the length of the crossfade the piece starts under, or 0 when
 * it starts out of silence. Out of silence the drone takes its time. Under a
 * fade it is up at once, and the second saw starts a few milliseconds late,
 * so the two come into step as the fade ends: the drone arrives on the
 * swell of its breath and not in the hollow of it.
 */
export function startDrone(ac: BaseAudioContext, at: number, dest: AudioNode, spec: DroneSpec, open?: AudioNode, under = 0): Drone {
  const rise = ac.createGain();
  rise.gain.value = 0;
  rise.gain.setValueAtTime(0, at);
  rise.gain.linearRampToValueAtTime(1, at + (under > 0 ? DRONE_RISE_UNDER_FADE : DRONE_RISE));
  rise.connect(dest);

  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  lp.frequency.value = 190;
  const body = ac.createGain();
  body.gain.value = 0.085;
  lp.connect(body).connect(rise);
  const saws = [spec.root, spec.root * (1 + DRONE_DETUNE)].map((f) => {
    const o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(lp);
    return o;
  });
  const sub = ac.createOscillator();
  sub.frequency.value = spec.sub;
  const subGain = ac.createGain();
  subGain.gain.value = 0.035;
  sub.connect(subGain).connect(rise);
  const fifth = ac.createOscillator();
  fifth.type = 'triangle';
  fifth.frequency.value = spec.fifth;
  const fifthGain = ac.createGain();
  fifthGain.gain.value = 0;
  fifth.connect(fifthGain).connect(rise);
  // The filter never sits still: a very slow wobble on top of where the section puts it.
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.045;
  const depth = ac.createGain();
  depth.gain.value = 40;
  lfo.connect(depth).connect(lp.frequency);
  open?.connect(lp.frequency);

  const all = [...saws, sub, fifth, lfo];
  const lag = (under * DRONE_DETUNE) / (1 + DRONE_DETUNE);
  for (const o of all) o.start(o === saws[1] ? at + lag : at);
  return {
    cutoff: lp.frequency,
    fifth: fifthGain.gain,
    stop: (t) => {
      for (const o of all) o.stop(t);
      window.setTimeout(
        () => {
          rise.disconnect();
          open?.disconnect(lp.frequency);
        },
        Math.max(0, (t - ac.currentTime) * 1000) + 200,
      );
    },
  };
}

export interface PadOptions {
  /** Where its filter sits, in Hz. Lower is duller. */
  cutoff?: number;
  /** How much saw is mixed into the triangle. None at all is a colder, hollow tone. */
  saw?: number;
  /** Added to the filter's frequency while the note sounds. */
  open?: AudioNode;
}

/** One held chord tone. A soft swell: slow in, held, slow out, overlapping the next chord. */
export function padNote(ac: BaseAudioContext, t: number, freq: number, dur: number, level: number, dest: AudioNode, options: PadOptions = {}): void {
  const attack = 1.8;
  const release = 2.6;
  const g = ac.createGain();
  // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
  g.gain.value = 0;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + attack);
  g.gain.setValueAtTime(level, t + dur);
  g.gain.linearRampToValueAtTime(0, t + dur + release);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = options.cutoff ?? 900;
  options.open?.connect(lp.frequency);
  lp.connect(g).connect(dest);
  const tri = ac.createOscillator();
  tri.type = 'triangle';
  tri.frequency.value = freq;
  const saw = ac.createOscillator();
  saw.type = 'sawtooth';
  saw.frequency.value = freq * 1.003;
  const sawGain = ac.createGain();
  sawGain.gain.value = options.saw ?? 0.3;
  tri.connect(lp);
  saw.connect(sawGain).connect(lp);
  for (const o of [tri, saw]) {
    o.start(t);
    o.stop(t + dur + release + 0.05);
  }
}

/** One part of a struck tone: its wave, its pitch against the note, and how much of it. */
export type Overtone = readonly [OscillatorType, number, number];

/** A struck glass tone: a sine with a little triangle and an octave on top, dying away. */
export const GLASS: readonly Overtone[] = [
  ['sine', 1, 1],
  ['triangle', 1.002, 0.3],
  ['sine', 2, 0.1],
];
/** The same strike on something colder: partials that are not in tune with each other, like a small bell. */
export const BELL: readonly Overtone[] = [
  ['sine', 1, 1],
  ['sine', 2.76, 0.16],
  ['sine', 5.4, 0.05],
];

/** One melody note, struck and left to die away. */
export function struckNote(ac: BaseAudioContext, t: number, freq: number, dur: number, level: number, dest: AudioNode, parts: readonly Overtone[] = GLASS): void {
  const g = ac.createGain();
  // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
  g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.014);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(dest);
  for (const [type, ratio, amount] of parts) {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = freq * ratio;
    const og = ac.createGain();
    og.gain.value = amount;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

export interface TickOptions {
  /** The higher of the two rows. */
  high: boolean;
  /** How far the cell has drained when it lands, 0 to 1. The thud climbs with it. */
  drain: number;
  level: number;
  /** Added to the thud's pitch, in cents, while it sounds. */
  bend?: AudioNode;
  /** Added to the pitch of the dry click, in Hz. */
  clickBend?: AudioNode;
}

/** The hammer, heard from across the room: a low thud that climbs as the cell drains, and a dry click. */
export function tick(ac: BaseAudioContext, noise: AudioBuffer, t: number, dest: AudioNode, options: TickOptions): void {
  const f = (options.high ? 118 : 84) + 44 * options.drain;
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.5, t);
  o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.11);
  options.bend?.connect(o.detune);
  const g = ac.createGain();
  // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
  g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(options.level, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.2);
  const click = 1500 + 900 * options.drain;
  hiss(ac, noise, t, dest, { dur: 0.022, level: options.level * 0.3, from: click, to: click, q: 3, bend: options.clickBend });
}

export interface HissOptions {
  dur: number;
  level: number;
  /** The band of noise let through, in Hz, at the start and at the end. */
  from: number;
  to: number;
  q: number;
  /** Rise to the end, like a breath, in place of a strike that dies away. */
  swell?: boolean;
  /** Added to the band's frequency, in Hz. */
  bend?: AudioNode;
}

/** A band of noise: the click of a strike, or the breath of a refresh. */
export function hiss(ac: BaseAudioContext, noise: AudioBuffer, t: number, dest: AudioNode, options: HissOptions): void {
  const { dur, level } = options;
  const src = ac.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = options.q;
  bp.frequency.setValueAtTime(options.from, t);
  bp.frequency.exponentialRampToValueAtTime(Math.max(20, options.to), t + dur);
  options.bend?.connect(bp.frequency);
  const g = ac.createGain();
  // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
  g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  if (options.swell) {
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  } else {
    g.gain.exponentialRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  src.connect(bp).connect(g).connect(dest);
  src.start(t, (t * 0.37) % 0.5);
  src.stop(t + dur + 0.03);
}
