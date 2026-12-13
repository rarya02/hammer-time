/**
 * The music of a contract, as a score. Nothing here makes a sound: this file
 * decides which notes happen in which bar and how loud each layer should be,
 * and contractPlayer.ts turns that into audio.
 *
 * It shares the title theme's key (D minor), its tempo and its bar, so one
 * can fade into the other. It is built to sit under a long session:
 *
 *  - While a pattern is being planned there is a calm bed: slow chords and
 *    a few plucked notes, with whole sections where the plucks rest.
 *  - While a run is going a bass line and a ticking clock come in, and a
 *    held tension rises with how far the lock bit has leaked. A refresh
 *    fills the bit back up and the tension lets go with it.
 *  - Three variants. Act 1 moves and syncopates. Act 2, where the player
 *    defends, is in the relative major with an even, deliberate step. The
 *    Wall has no thirds in its chords, sits higher and thinner, and leaves
 *    long gaps.
 *  - Phrases are picked from small pools with a seeded generator, so each
 *    time round the form has the same shape and different notes.
 */

import { BAR, STEP, STEPS_PER_BAR } from './music';

export type ContractVariant = 'attack' | 'defend' | 'wall';
export const CONTRACT_VARIANTS: readonly ContractVariant[] = ['attack', 'defend', 'wall'];
/** Where the run is: nothing started, going, stopped part way, or over. */
export type ContractPhase = 'planning' | 'running' | 'paused' | 'won' | 'failed';

export const CONTRACT_LAYERS = ['benchPad', 'benchPulse', 'benchBass', 'benchTension', 'benchResolve'] as const;
export type ContractLayer = (typeof CONTRACT_LAYERS)[number];

export const CONTRACT_SECTION_BARS = 8;

export type ContractEvent =
  /** One held chord tone. */
  | { kind: 'pad'; layer: 'benchPad'; at: number; freq: number; dur: number; gain: number }
  /** One plucked note of the planning bed. */
  | { kind: 'pluck'; layer: 'benchPulse'; at: number; freq: number; gain: number }
  /** One note of the bass line that comes in with a run. */
  | { kind: 'bass'; layer: 'benchBass'; at: number; freq: number; dur: number; gain: number }
  /** One tick of the clock. `edge` ticks fall between the others and are only heard when the bit is close to flipping. */
  | { kind: 'tick'; layer: 'benchTension'; at: number; gain: number; edge: boolean };

const D2 = 73.416;
/** Semitones above D2 to a frequency. */
const hz = (semis: number) => D2 * 2 ** (semis / 12);

type ChordName = 'Dm9' | 'Bb' | 'Gm' | 'F' | 'C' | 'Asus' | 'Dsus' | 'Csus' | 'Bbsus' | 'Gsus';

interface Chord {
  /** The bass note, in semitones above D2. */
  root: number;
  /** The held voicing, in semitones above D2. */
  pad: readonly number[];
  /** Notes the plucks may use, low to high, in semitones above D2. */
  tones: readonly number[];
}

/** Every chord is spelled from D natural minor. The sus chords have no third: they are for The Wall. */
const CHORDS: Record<ChordName, Chord> = {
  Dm9: { root: 0, pad: [12, 19, 26, 27], tones: [24, 27, 31, 34, 38] },
  Bb: { root: 8, pad: [8, 15, 19, 24], tones: [24, 27, 31, 32, 36] },
  Gm: { root: 5, pad: [5, 15, 20, 24], tones: [24, 27, 29, 32, 36] },
  F: { root: 3, pad: [3, 15, 19, 22], tones: [27, 29, 31, 34, 39] },
  C: { root: 10, pad: [10, 17, 22, 24], tones: [24, 29, 31, 34, 36] },
  Asus: { root: 7, pad: [7, 14, 19, 24], tones: [24, 26, 31, 36, 38] },
  Dsus: { root: 0, pad: [24, 31, 38], tones: [36, 38, 43, 50] },
  Csus: { root: -2, pad: [22, 29, 36], tones: [34, 36, 41, 48] },
  Bbsus: { root: -4, pad: [20, 27, 34], tones: [32, 39, 46, 48] },
  Gsus: { root: -7, pad: [17, 24, 31], tones: [36, 41, 43, 48] },
};

/** A plucked phrase over two bars: [step 0 to 31, index into the chord's tones, loudness]. */
type Phrase = readonly (readonly [number, number, number])[];
/** A bar of bass: [step 0 to 15, octaves above the root, loudness, length in steps]. */
type BassBar = readonly (readonly [number, number, number, number])[];
/** A bar of clock ticks: [step, loudness, 1 for an edge tick]. */
type TickBar = readonly (readonly [number, number, number])[];

type Density = 'rest' | 'sparse' | 'flowing';

interface Section {
  chords: readonly [ChordName, ChordName, ChordName, ChordName];
  pluck: Density;
  pad: number;
}

interface Score {
  form: readonly Section[];
  phrases: Record<Exclude<Density, 'rest'>, readonly Phrase[]>;
  bass: readonly BassBar[];
  ticks: TickBar;
  /** How long a chord tone is held past its two bars, as a share of them. */
  hold: number;
}

const SCORES: Record<ContractVariant, Score> = {
  // Act 1: the player attacks. It leans forward: threes against the bar, a bass that pushes.
  attack: {
    form: [
      { chords: ['Dm9', 'Dm9', 'Bb', 'Gm'], pluck: 'sparse', pad: 0.9 },
      { chords: ['Dm9', 'Bb', 'Gm', 'Asus'], pluck: 'flowing', pad: 1 },
      { chords: ['Bb', 'C', 'Dm9', 'Dm9'], pluck: 'rest', pad: 1.1 },
      { chords: ['Dm9', 'F', 'Gm', 'Asus'], pluck: 'flowing', pad: 1 },
      { chords: ['Gm', 'Bb', 'C', 'Dm9'], pluck: 'sparse', pad: 1 },
      { chords: ['Dm9', 'Dm9', 'Gm', 'Asus'], pluck: 'rest', pad: 0.9 },
    ],
    phrases: {
      sparse: [
        [[0, 0, 1], [6, 2, 0.7], [22, 1, 0.8]],
        [[4, 2, 0.9], [16, 0, 0.8], [26, 3, 0.6]],
        [[0, 1, 0.9], [12, 3, 0.7]],
        [[8, 0, 0.8], [14, 2, 0.7], [28, 1, 0.6]],
      ],
      flowing: [
        [[0, 0, 1], [3, 2, 0.6], [6, 1, 0.8], [12, 3, 0.7], [16, 2, 0.9], [19, 4, 0.6], [22, 1, 0.7]],
        [[0, 2, 0.9], [3, 0, 0.6], [6, 3, 0.8], [10, 2, 0.6], [16, 1, 0.9], [22, 0, 0.7], [28, 2, 0.6]],
        [[2, 0, 0.8], [6, 1, 0.7], [8, 2, 0.9], [14, 4, 0.6], [18, 3, 0.8], [24, 1, 0.7]],
        [[0, 3, 0.9], [6, 2, 0.7], [12, 1, 0.8], [16, 0, 0.9], [19, 2, 0.6], [22, 3, 0.7], [27, 4, 0.5]],
      ],
    },
    bass: [
      [[0, 0, 1, 2], [3, 0, 0.6, 2], [6, 1, 0.7, 2], [8, 0, 0.9, 2], [11, 0, 0.6, 2], [14, 1, 0.6, 2]],
      [[0, 0, 1, 2], [3, 0, 0.6, 2], [6, 0, 0.7, 2], [8, 0, 0.9, 2], [12, 1, 0.7, 3]],
      [[0, 0, 1, 3], [6, 0, 0.7, 2], [8, 0, 0.8, 2], [11, 1, 0.6, 2], [14, 0, 0.6, 2]],
    ],
    ticks: [[0, 0.9, 0], [2, 0.5, 0], [4, 0.7, 0], [6, 0.5, 0], [8, 0.9, 0], [10, 0.5, 0], [12, 0.7, 0], [14, 0.5, 0], [1, 0.5, 1], [3, 0.5, 1], [5, 0.5, 1], [7, 0.6, 1], [9, 0.5, 1], [11, 0.5, 1], [13, 0.5, 1], [15, 0.7, 1]],
    hold: 0.2,
  },
  // Act 2: the player defends. The relative major, and one even step after another.
  defend: {
    form: [
      { chords: ['F', 'C', 'Dm9', 'Bb'], pluck: 'sparse', pad: 1 },
      { chords: ['F', 'C', 'Bb', 'Bb'], pluck: 'flowing', pad: 1 },
      { chords: ['Dm9', 'Bb', 'F', 'C'], pluck: 'rest', pad: 1.1 },
      { chords: ['F', 'Gm', 'Bb', 'C'], pluck: 'flowing', pad: 1 },
      { chords: ['Dm9', 'Bb', 'F', 'C'], pluck: 'sparse', pad: 1 },
    ],
    phrases: {
      // Half notes and quarter notes, always on the beat.
      sparse: [
        [[0, 0, 1], [8, 2, 0.7], [16, 1, 0.8], [24, 2, 0.7]],
        [[0, 1, 0.9], [8, 2, 0.7], [16, 0, 0.8], [24, 3, 0.7]],
        [[0, 0, 0.9], [16, 2, 0.8]],
      ],
      flowing: [
        [[0, 0, 1], [4, 2, 0.6], [8, 1, 0.8], [12, 2, 0.6], [16, 0, 0.9], [20, 2, 0.6], [24, 1, 0.8], [28, 3, 0.6]],
        [[0, 0, 1], [4, 1, 0.6], [8, 2, 0.8], [12, 1, 0.6], [16, 0, 0.9], [20, 2, 0.6], [24, 3, 0.8], [28, 2, 0.6]],
        [[0, 2, 0.9], [4, 1, 0.6], [8, 0, 0.8], [12, 1, 0.6], [16, 2, 0.9], [20, 3, 0.6], [24, 2, 0.8], [28, 1, 0.6]],
      ],
    },
    bass: [
      [[0, 0, 1, 3], [4, 0, 0.7, 3], [8, 0, 0.9, 3], [12, 0, 0.7, 3]],
      [[0, 0, 1, 3], [4, 0, 0.7, 3], [8, 1, 0.8, 3], [12, 0, 0.7, 3]],
    ],
    ticks: [[0, 0.9, 0], [4, 0.6, 0], [8, 0.8, 0], [12, 0.6, 0], [2, 0.5, 1], [6, 0.5, 1], [10, 0.5, 1], [14, 0.6, 1]],
    hold: 0.3,
  },
  // The Wall: open fifths, high and thin, and a long way between one note and the next.
  wall: {
    form: [
      { chords: ['Dsus', 'Dsus', 'Csus', 'Dsus'], pluck: 'sparse', pad: 1 },
      { chords: ['Dsus', 'Bbsus', 'Csus', 'Dsus'], pluck: 'rest', pad: 1.1 },
      { chords: ['Gsus', 'Dsus', 'Bbsus', 'Csus'], pluck: 'sparse', pad: 1 },
      { chords: ['Dsus', 'Csus', 'Dsus', 'Dsus'], pluck: 'flowing', pad: 0.9 },
    ],
    phrases: {
      sparse: [[[4, 2, 0.9]], [[0, 1, 0.8], [20, 3, 0.6]], [[12, 0, 0.8]], [[8, 3, 0.7], [26, 1, 0.6]]],
      flowing: [
        [[0, 0, 0.9], [10, 2, 0.7], [20, 1, 0.7]],
        [[4, 3, 0.8], [14, 1, 0.7], [24, 2, 0.6]],
      ],
    },
    bass: [
      [[0, 0, 1, 8], [10, 0, 0.6, 5]],
      [[0, 0, 1, 12]],
    ],
    ticks: [[0, 0.9, 0], [8, 0.7, 0], [4, 0.5, 1], [12, 0.5, 1], [14, 0.4, 1]],
    hold: 0.5,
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

/** Which phrase each pair of bars in a section plays, or -1 for none. Decided per section, so both bars of a pair agree. */
function phraseChoices(variant: ContractVariant, sectionNumber: number): number[] {
  const score = SCORES[variant];
  const section = score.form[sectionNumber % score.form.length];
  if (section.pluck === 'rest') return [-1, -1, -1, -1];
  const pool = score.phrases[section.pluck];
  const rand = rng(sectionNumber * 7919 + SEEDS[variant]);
  let last = -1;
  return section.chords.map(() => {
    // Now and then a phrase is left out, so no section is wall to wall.
    const rests = rand() < (section.pluck === 'sparse' ? 0.3 : 0.12);
    let pick = Math.floor(rand() * pool.length);
    if (pick === last) pick = (pick + 1) % pool.length;
    if (rests) return -1;
    last = pick;
    return pick;
  });
}

/** The chord under a bar, for anything that needs to follow the harmony. */
export function contractChord(variant: ContractVariant, bar: number): { name: string; root: number } {
  const score = SCORES[variant];
  const section = score.form[Math.floor(bar / CONTRACT_SECTION_BARS) % score.form.length];
  const name = section.chords[Math.floor((bar % CONTRACT_SECTION_BARS) / 2)];
  return { name, root: hz(CHORDS[name].root) };
}

/** Everything that starts in one bar. Times are seconds from the start of the bar. */
export function composeContractBar(variant: ContractVariant, bar: number): ContractEvent[] {
  const score = SCORES[variant];
  const sectionNumber = Math.floor(bar / CONTRACT_SECTION_BARS);
  const section = score.form[sectionNumber % score.form.length];
  const inSection = bar % CONTRACT_SECTION_BARS;
  const pair = Math.floor(inSection / 2);
  const first = inSection % 2 === 0;
  const chord = CHORDS[section.chords[pair]];
  const rand = rng(bar * 104729 + SEEDS[variant]);
  const events: ContractEvent[] = [];

  if (first) {
    for (const s of chord.pad) events.push({ kind: 'pad', layer: 'benchPad', at: 0, freq: hz(s), dur: BAR * 2 * (1 + score.hold), gain: section.pad });
  }

  const choice = phraseChoices(variant, sectionNumber)[pair];
  if (choice >= 0) {
    const offset = first ? 0 : STEPS_PER_BAR;
    for (const [step, tone, loud] of score.phrases[section.pluck as Exclude<Density, 'rest'>][choice]) {
      if (step < offset || step >= offset + STEPS_PER_BAR) continue;
      events.push({ kind: 'pluck', layer: 'benchPulse', at: (step - offset) * STEP, freq: hz(chord.tones[tone % chord.tones.length]), gain: loud * (0.85 + rand() * 0.15) });
    }
  }

  const bass = score.bass[Math.floor(rand() * score.bass.length)];
  for (const [step, octave, loud, len] of bass) {
    events.push({ kind: 'bass', layer: 'benchBass', at: step * STEP, freq: hz(chord.root + 12 * octave), dur: len * STEP, gain: loud });
  }

  for (const [step, loud, edge] of score.ticks) {
    events.push({ kind: 'tick', layer: 'benchTension', at: step * STEP, gain: loud, edge: edge === 1 });
  }

  return events;
}

/** How one moment of a contract should sound: the whole deck, each layer, and how hard the tension is pressing. */
export interface ContractMix {
  /** Overall level of the contract music, 0 to 1. */
  level: number;
  /** Where the lowpass over the whole of it sits, in Hz. Low is muffled. */
  cutoff: number;
  layers: Record<ContractLayer, number>;
  /** The dissonant edge of the tension and the ticks between the ticks, 0 to 1. */
  edge: number;
  /** How fast the held tension trembles, in Hz. */
  tremolo: number;
}

/** How much of the tension each variant lets through. Defending stays more composed, The Wall colder still. */
const TENSION: Record<ContractVariant, number> = { attack: 1, defend: 0.8, wall: 0.7 };

/**
 * The mix for a phase. `intensity` is how far the lock bit has leaked toward
 * its flip, 0 to 1, and only matters while a run is going.
 */
export function contractMix(phase: ContractPhase, intensity: number, variant: ContractVariant): ContractMix {
  const x = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0));
  const quiet = { benchPad: 0, benchPulse: 0, benchBass: 0, benchTension: 0, benchResolve: 1 };
  switch (phase) {
    case 'planning':
      return { level: 0.8, cutoff: 2600, layers: { ...quiet, benchPad: 1, benchPulse: 1 }, edge: 0, tremolo: 3 };
    case 'running': {
      const press = TENSION[variant];
      return {
        level: 0.85 + 0.15 * x,
        cutoff: 2600 + 3400 * x,
        layers: { ...quiet, benchPad: 0.9, benchPulse: 0.7, benchBass: 0.45 + 0.55 * x, benchTension: press * (0.12 + 0.88 * x ** 1.3) },
        edge: press * Math.max(0, (x - 0.55) / 0.45) ** 2,
        tremolo: 3 + 6 * x,
      };
    }
    case 'paused':
      // Still there, but in the next room.
      return { level: 0.42, cutoff: 520, layers: { ...quiet, benchPad: 0.9, benchPulse: 0.25 }, edge: 0, tremolo: 3 };
    case 'won':
      // The bass and the tension let go at once. What is left makes room for the resolution.
      return { level: 0.8, cutoff: 3200, layers: { ...quiet, benchPad: 0.5 }, edge: 0, tremolo: 3 };
    case 'failed':
      // Everything drops out.
      return { level: 0.8, cutoff: 1800, layers: quiet, edge: 0, tremolo: 3 };
  }
}

/** Seconds after a result before the planning bed comes back. */
export const RESULT_HOLD: Record<'won' | 'failed', number> = { won: 4.5, failed: 3.2 };
