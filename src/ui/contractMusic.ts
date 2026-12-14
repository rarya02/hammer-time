/**
 * The music of a contract, as a score. Nothing here makes a sound: this file
 * decides which notes happen in which bar and how much of each layer a
 * moment of the run should hear, and contractPlayer.ts turns that into audio.
 *
 * It belongs to the same soundtrack as the title theme and is played on the
 * same instruments, in A minor, the key a fifth above the title's D minor,
 * at 83 beats a minute. But where the title is a piece of music, this is a
 * bed to work over, and there is very little in it.
 *
 *  - The core is a low drone and a soft pulse: one tick on the first beat of
 *    the bar and one on the third, and nothing else.
 *  - There is no melody and there are no chords. Now and then one struck
 *    note, or two, and then a long stretch of drone and pulse alone.
 *  - A run adds the other two beats, and a single held note over the drone.
 *
 * So what a player hears changing is the run itself. As the lock bit leaks
 * the pulse divides, into eighths and then into sixteenths, the tick climbs
 * in pitch as a draining cell does in the title, and the filters open. A
 * refresh fills the bit back up and all of it lets go at once. It tightens.
 * It does not get louder.
 *
 * Three light variants on the one bed. Act 1 puts its few notes between the
 * beats. Act 2, where the player defends, puts them on the beat at even
 * distances, holds the plain fifth, and its pulse divides once and no
 * further. The Wall has a bell, high up and rare, a hollow held tone and
 * half the strikes.
 */

/** Seconds per step (a sixteenth note): 83 beats a minute. */
export const CONTRACT_STEP = 0.18;
export const CONTRACT_STEPS_PER_BAR = 16;
export const CONTRACT_BAR = CONTRACT_STEP * CONTRACT_STEPS_PER_BAR;
export const CONTRACT_SECTION_BARS = 8;

/** What the piece is, in words. A test holds it against the title theme's. */
export const CONTRACT_THEME = {
  tonic: 'A',
  mode: 'minor',
  bpm: 60 / (CONTRACT_STEP * 4),
  instruments: ['drone', 'tick', 'a struck note now and then', 'one held note in a run'],
} as const;

/** The drone: a low A, the same A as a sine under it, and the E above. The title's is the same instrument on D. */
export const CONTRACT_DRONE = { root: 55, sub: 55, fifth: 82.41 } as const;

export type ContractVariant = 'attack' | 'defend' | 'wall';
export const CONTRACT_VARIANTS: readonly ContractVariant[] = ['attack', 'defend', 'wall'];
/** Where the run is: nothing started, going, stopped part way, or over. */
export type ContractPhase = 'planning' | 'running' | 'paused' | 'won' | 'failed';

export const CONTRACT_LAYERS = ['benchDrone', 'benchPad', 'benchMelody', 'benchPulse', 'benchTension', 'benchResolve'] as const;
export type ContractLayer = (typeof CONTRACT_LAYERS)[number];

/**
 * How much of the pulse a strike belongs to. 0 is the backbone, always
 * heard. 1 is the rest of the beat, heard in a run. 2 and 3 are the eighths
 * and the sixteenths the pulse divides into as the lock bit leaks.
 */
export type Tier = 0 | 1 | 2 | 3;

export type ContractEvent =
  /** Where the drone should drift to over this bar. */
  | { kind: 'drone'; layer: 'benchDrone'; at: number; cutoff: number; fifth: number }
  /** The one held note. It is only heard while a run is going. */
  | { kind: 'pad'; layer: 'benchPad'; at: number; freq: number; dur: number; gain: number }
  /** One struck note. */
  | { kind: 'note'; layer: 'benchMelody'; at: number; freq: number; dur: number; gain: number }
  /** One soft strike of the pulse. */
  | { kind: 'tick'; layer: 'benchPulse' | 'benchTension'; at: number; gain: number; tier: Tier; high: boolean };

/** A natural minor, as semitones above A. */
const SCALE = [0, 2, 3, 5, 7, 8, 10];
const A4 = 440;

/** Frequency of a scale degree. 0 is A4, 7 is A5, -3 is E4. */
export function contractDegree(degree: number): number {
  const octave = Math.floor(degree / 7);
  const semis = SCALE[((degree % 7) + 7) % 7] + 12 * octave;
  return A4 * 2 ** (semis / 12);
}

/** A figure: one struck note or two, inside one bar. Each is [step, scale degree, length in steps]. */
type Figure = readonly (readonly [number, number, number])[];

/** Act 1. Mostly the fifth and the home note, and they land between the beats. */
const ATTACK_FIGURES: readonly Figure[] = [
  // The fifth, struck twice: a row being hammered.
  [[2, -3, 3], [5, -3, 10]],
  [[6, 0, 10]],
  // Up a fourth, to home.
  [[2, -3, 4], [6, 0, 10]],
  // A step down that does not settle.
  [[3, 2, 5], [8, 1, 8]],
  [[10, -3, 6]],
  [[6, 4, 10]],
];

/** Act 2. The same few notes, on the beat, a half note apart. */
const DEFEND_FIGURES: readonly Figure[] = [
  [[0, 0, 16]],
  [[0, -3, 8], [8, -3, 8]],
  [[0, -3, 8], [8, 0, 8]],
  [[0, 2, 16]],
  [[0, 0, 8], [8, 0, 8]],
];

/** The Wall. A bell, high up: the fifth, the octave, a fall of a fourth. Never a third. */
const WALL_FIGURES: readonly Figure[] = [
  [[0, 4, 16]],
  [[0, 7, 12], [12, 4, 4]],
  [[4, 0, 12]],
  [[0, 4, 10], [10, 4, 6]],
];

/** A strike of the pulse: [step, loudness 0 to 1, tier, 1 for the higher of the two rows]. */
type Strike = readonly [number, number, Tier, 0 | 1];

interface Section {
  /** Where the drone's filter and its fifth drift to. This slow drift is most of what tells one stretch from the next. */
  cutoff: number;
  fifth: number;
  /** The bar of this section a figure falls in, or null for a section of drone and pulse alone. */
  figure: number | null;
  /** Which of the four pairs of bars the held note of a run sounds in. It breathes out now and then. */
  held: readonly [boolean, boolean, boolean, boolean];
}

interface Score {
  form: readonly Section[];
  figures: readonly Figure[];
  /** The one note a run holds over the drone, as a scale degree. */
  hold: number;
  /** Whether a figure may fall a bar early or late, so the gaps are never quite the same. */
  loose: boolean;
  pulse: readonly Strike[];
}

const Y = true;
const N = false;

const SCORES: Record<ContractVariant, Score> = {
  // Act 1: the player attacks. A figure about every half a minute, never quite where the last cycle had it.
  attack: {
    form: [
      { cutoff: 180, fifth: 0.2, figure: null, held: [Y, Y, Y, N] },
      { cutoff: 210, fifth: 0.4, figure: 2, held: [Y, Y, Y, N] },
      { cutoff: 240, fifth: 0.7, figure: 5, held: [Y, Y, N, Y] },
      { cutoff: 260, fifth: 0.9, figure: 6, held: [Y, Y, Y, N] },
      { cutoff: 200, fifth: 1, figure: null, held: [N, Y, Y, Y] },
      { cutoff: 250, fifth: 0.6, figure: 1, held: [Y, Y, Y, N] },
      { cutoff: 270, fifth: 0.8, figure: 4, held: [Y, N, Y, Y] },
      { cutoff: 190, fifth: 0.3, figure: 6, held: [Y, Y, Y, N] },
    ],
    figures: ATTACK_FIGURES,
    // The minor third: the darkest note of the key.
    hold: -5,
    loose: true,
    pulse: [
      [0, 1, 0, 0], [8, 0.8, 0, 0],
      [4, 0.7, 1, 0], [12, 0.7, 1, 0],
      // The eighths are the row on the other side.
      [2, 0.5, 2, 1], [6, 0.5, 2, 1], [10, 0.5, 2, 1], [14, 0.55, 2, 1],
      [1, 0.3, 3, 1], [3, 0.35, 3, 1], [5, 0.3, 3, 1], [7, 0.35, 3, 1], [9, 0.3, 3, 1], [11, 0.35, 3, 1], [13, 0.3, 3, 1], [15, 0.4, 3, 1],
    ],
  },
  // Act 2: the player defends. A figure in the same bar of each section, the plain fifth held, and the pulse divides once and no further.
  defend: {
    form: [
      { cutoff: 190, fifth: 0.4, figure: null, held: [Y, Y, Y, Y] },
      { cutoff: 210, fifth: 0.5, figure: 4, held: [Y, Y, Y, N] },
      { cutoff: 230, fifth: 0.7, figure: 4, held: [Y, Y, Y, Y] },
      { cutoff: 240, fifth: 0.8, figure: 4, held: [Y, Y, Y, N] },
      { cutoff: 200, fifth: 0.9, figure: null, held: [Y, Y, Y, Y] },
      { cutoff: 230, fifth: 0.6, figure: 4, held: [Y, Y, Y, N] },
      { cutoff: 240, fifth: 0.7, figure: 4, held: [Y, Y, Y, Y] },
      { cutoff: 195, fifth: 0.4, figure: 4, held: [Y, Y, Y, N] },
    ],
    figures: DEFEND_FIGURES,
    hold: -3,
    loose: false,
    pulse: [
      [0, 1, 0, 0], [8, 0.85, 0, 0],
      [4, 0.75, 1, 0], [12, 0.75, 1, 0],
      [2, 0.45, 2, 0], [6, 0.45, 2, 0], [10, 0.45, 2, 0], [14, 0.45, 2, 0],
    ],
  },
  // The Wall: a drone that is mostly fifth, half the strikes, a bell every three quarters of a minute, and a held tone that is there half the time.
  wall: {
    form: [
      { cutoff: 150, fifth: 0.9, figure: null, held: [Y, Y, N, N] },
      { cutoff: 165, fifth: 1.1, figure: 4, held: [Y, Y, N, N] },
      { cutoff: 180, fifth: 1.2, figure: null, held: [N, Y, Y, N] },
      { cutoff: 160, fifth: 1.3, figure: 5, held: [Y, Y, N, N] },
      { cutoff: 175, fifth: 1.1, figure: null, held: [N, N, Y, Y] },
      { cutoff: 185, fifth: 1.2, figure: 4, held: [Y, Y, N, N] },
      { cutoff: 170, fifth: 1, figure: null, held: [N, Y, Y, N] },
      { cutoff: 150, fifth: 0.9, figure: 2, held: [Y, Y, N, N] },
    ],
    figures: WALL_FIGURES,
    // The fifth, an octave up, with nothing in it but the note.
    hold: 4,
    loose: true,
    pulse: [
      [0, 1, 0, 1], [8, 0.7, 0, 1],
      [12, 0.6, 1, 1],
      [4, 0.5, 2, 1], [14, 0.45, 2, 1],
      [6, 0.35, 3, 1], [10, 0.35, 3, 1], [15, 0.35, 3, 1],
    ],
  },
};

/** How many bars before a variant's form comes round again. */
export function contractCycleBars(variant: ContractVariant): number {
  return SCORES[variant].form.length * CONTRACT_SECTION_BARS;
}

/** A small seeded generator, so the same bar always comes out the same. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEEDS: Record<ContractVariant, number> = { attack: 101, defend: 211, wall: 307 };

/**
 * Which figure of the pool each section of one time round the form plays, or
 * -1 for none. They are drawn in order, so no figure is heard twice running.
 */
function draw(variant: ContractVariant, cycle: number): number[] {
  const score = SCORES[variant];
  const rand = rng(cycle * 7919 + SEEDS[variant]);
  let last = -1;
  return score.form.map((section) => {
    if (section.figure === null) return -1;
    let pick = Math.floor(rand() * score.figures.length);
    if (pick === last) pick = (pick + 1) % score.figures.length;
    last = pick;
    return pick;
  });
}

/** The figure a section plays and the bar it falls in, or null. Decided once per section, so it can be asked from any bar. */
function figureOf(variant: ContractVariant, sectionNumber: number): { bar: number; figure: Figure } | null {
  const score = SCORES[variant];
  const index = sectionNumber % score.form.length;
  const cycle = Math.floor(sectionNumber / score.form.length);
  const section = score.form[index];
  if (section.figure === null) return null;
  // The first time round it is exactly as written. After that a figure may fall a bar early or late.
  const drift = score.loose && cycle > 0 ? Math.floor(rng(sectionNumber * 15485863 + SEEDS[variant])() * 3) - 1 : 0;
  const bar = Math.max(0, Math.min(CONTRACT_SECTION_BARS - 1, section.figure + drift));
  return { bar, figure: score.figures[draw(variant, cycle)[index]] };
}

/** Every figure a variant can play, as frequencies in order. For tests. */
export function contractFigures(variant: ContractVariant): number[][] {
  return SCORES[variant].figures.map((figure) => figure.map(([, degree]) => contractDegree(degree)));
}

/** Everything that starts in one bar. Times are seconds from the start of the bar. */
export function composeContractBar(variant: ContractVariant, bar: number): ContractEvent[] {
  const score = SCORES[variant];
  const sectionNumber = Math.floor(bar / CONTRACT_SECTION_BARS);
  const section = score.form[sectionNumber % score.form.length];
  const inSection = bar % CONTRACT_SECTION_BARS;
  const rand = rng(bar * 104729 + SEEDS[variant]);
  const events: ContractEvent[] = [];

  events.push({ kind: 'drone', layer: 'benchDrone', at: 0, cutoff: section.cutoff, fifth: section.fifth });

  // One note, swelled in and held for two bars. Only a run lets it through.
  if (inSection % 2 === 0 && section.held[inSection / 2]) {
    events.push({ kind: 'pad', layer: 'benchPad', at: 0, freq: contractDegree(score.hold), dur: CONTRACT_BAR * 2, gain: 1 });
  }

  const placed = figureOf(variant, sectionNumber);
  if (placed && placed.bar === inSection) {
    for (const [step, degree, len] of placed.figure) {
      events.push({
        kind: 'note',
        layer: 'benchMelody',
        at: step * CONTRACT_STEP,
        freq: contractDegree(degree),
        dur: Math.max(1.3, len * CONTRACT_STEP * 1.6),
        gain: 0.8 + rand() * 0.2,
      });
    }
  }

  // The pulse is the backbone. It is written out in full in every bar, and the run decides how much of it is heard.
  // Only the very first bar of the piece is without it: the drone alone.
  if (bar > 0) {
    for (const [step, loud, tier, high] of score.pulse) {
      events.push({ kind: 'tick', layer: tier < 2 ? 'benchPulse' : 'benchTension', at: step * CONTRACT_STEP, gain: loud, tier, high: high === 1 });
    }
  }

  return events;
}

/** How one moment of a contract should sound: the whole deck, each layer, and how hard the run is pressing. */
export interface ContractMix {
  /** Overall level of the contract music, 0 to 1. */
  level: number;
  /** Where the lowpass over the whole of it sits, in Hz. Low is muffled. */
  cutoff: number;
  layers: Record<ContractLayer, number>;
  /** How much of what a run adds is let through: the other two beats, and the one held note. 0 to 1. */
  run: number;
  /** How much of the eighths is heard: the pulse dividing once. 0 to 1. */
  tight: number;
  /** How much of the sixteenths is heard, and of the thin held tone that beats faster the closer the flip is. 0 to 1. */
  edge: number;
  /** How far the tick has climbed and the filters have opened, 0 to 1. */
  bright: number;
}

/** How much of the tension each variant lets through. Defending stays more composed, The Wall colder still. */
const TENSION: Record<ContractVariant, number> = { attack: 1, defend: 0.8, wall: 0.7 };

/**
 * How much the level comes down between a run with the lock bit full and one
 * at its flip. Rendered and measured, the two are as loud as each other
 * within a tenth of a decibel with no trim at all, because what the tension
 * adds is thin and high. This leans it a quarter of a decibel the other way,
 * so the brighter sound can never read as the louder one.
 */
const LEVEL_TRIM = 0.03;

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * The mix for a phase. `intensity` is how far the lock bit has leaked toward
 * its flip, 0 to 1, and only matters while a run is going. Tension is made
 * by dividing the pulse and opening the filters. The level comes down a
 * little as they open, so a run near its flip is tighter and no louder.
 */
export function contractMix(phase: ContractPhase, intensity: number, variant: ContractVariant): ContractMix {
  const x = clamp01(Number.isFinite(intensity) ? intensity : 0);
  const none = { benchDrone: 0, benchPad: 0, benchMelody: 0, benchPulse: 0, benchTension: 0, benchResolve: 1 };
  const still = { run: 0, tight: 0, edge: 0, bright: 0 };
  switch (phase) {
    case 'planning':
      // The bed and nothing else: the drone, the two beat pulse, and a struck note now and then.
      return { level: 0.8, cutoff: 2400, layers: { ...none, benchDrone: 0.9, benchMelody: 1, benchPulse: 0.9 }, ...still };
    case 'running': {
      const press = TENSION[variant];
      return {
        level: 0.86 - LEVEL_TRIM * x,
        cutoff: 2800 + 5200 * x,
        layers: { ...none, benchDrone: 1, benchPad: 1, benchMelody: 1, benchPulse: 1, benchTension: 1 },
        run: 1,
        tight: press * smooth(clamp01((x - 0.12) / 0.4)),
        edge: press * clamp01((x - 0.55) / 0.45) ** 2,
        bright: x,
      };
    }
    case 'paused':
      // Still there, but in the next room.
      return { level: 0.42, cutoff: 420, layers: { ...none, benchDrone: 0.8, benchMelody: 0.2, benchPulse: 0.4 }, ...still };
    case 'won':
      // The pulse stops. The drone stays under the resolution.
      return { level: 0.8, cutoff: 3200, layers: { ...none, benchDrone: 0.7 }, ...still };
    case 'failed':
      // Everything drops out.
      return { level: 0.8, cutoff: 1800, layers: none, ...still };
  }
}

/** Seconds after a result before the planning bed comes back. */
export const RESULT_HOLD: Record<'won' | 'failed', number> = { won: 4.5, failed: 3.2 };
