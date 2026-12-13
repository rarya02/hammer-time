/**
 * The music of a contract, as a score. Nothing here makes a sound: this file
 * decides which notes happen in which bar and how loud each layer should be,
 * and contractPlayer.ts turns that into audio.
 *
 * It is a different piece from the title theme, on purpose. The theme is slow
 * and ambient, in D minor, made of a drone, held chords and a sparse melody.
 * This one is in E minor at 120 beats a minute, more than twice the theme's
 * pace, and it is a machine: a sequenced bass, a kick, short clicks and a
 * plucked lead. Nothing is held and nothing drifts. It is work against a
 * clock.
 *
 *  - While a pattern is being planned it is light: the bones of the bass
 *    line, a few clicks, and the lead.
 *  - While a run is going the whole beat comes in: the kick, the rest of the
 *    bass line and the clicks. A layer of sixteenths rises with how far the
 *    lock bit has leaked, and near the flip a note a semitone off starts to
 *    grind against it. A refresh fills the bit back up and it lets go.
 *  - Three variants on the one track. Act 1 syncopates and pushes. Act 2,
 *    where the player defends, puts every note on the beat and leans on the
 *    major chords of the key. The Wall plays half as much, has no thirds in
 *    its chords, and leaves long gaps.
 *  - Bass lines and lead phrases are picked from small pools with a seeded
 *    generator, so each time round the form has the same shape and
 *    different notes.
 */

/** Seconds per step (a sixteenth note): 120 beats a minute. */
export const CONTRACT_STEP = 0.125;
export const CONTRACT_STEPS_PER_BAR = 16;
export const CONTRACT_BAR = CONTRACT_STEP * CONTRACT_STEPS_PER_BAR;
export const CONTRACT_SECTION_BARS = 8;

/** What the piece is, in words. A test holds it apart from the title theme's. */
export const CONTRACT_THEME = {
  tonic: 'E',
  mode: 'minor',
  bpm: 60 / (CONTRACT_STEP * 4),
  instruments: ['sequenced bass', 'kick', 'clicks', 'plucked lead', 'pulse'],
} as const;

export type ContractVariant = 'attack' | 'defend' | 'wall';
export const CONTRACT_VARIANTS: readonly ContractVariant[] = ['attack', 'defend', 'wall'];
/** Where the run is: nothing started, going, stopped part way, or over. */
export type ContractPhase = 'planning' | 'running' | 'paused' | 'won' | 'failed';

export const CONTRACT_LAYERS = ['benchBass', 'benchKick', 'benchClick', 'benchLead', 'benchTension', 'benchResolve'] as const;
export type ContractLayer = (typeof CONTRACT_LAYERS)[number];

export type ContractEvent =
  /** One note of the sequenced bass. `run` notes are only heard while a run is going. */
  | { kind: 'bass'; layer: 'benchBass'; at: number; freq: number; dur: number; gain: number; run: boolean }
  /** The beat. */
  | { kind: 'kick'; layer: 'benchKick'; at: number; gain: number }
  /** A short click: a closed hat or a rim. `run` clicks are only heard while a run is going. */
  | { kind: 'click'; layer: 'benchClick'; at: number; gain: number; tone: 'hat' | 'rim'; run: boolean }
  /** One plucked note of the lead. */
  | { kind: 'lead'; layer: 'benchLead'; at: number; freq: number; gain: number }
  /** One short pitched blip of the tension. `edge` blips are off by a step and only heard near the flip. */
  | { kind: 'pulse'; layer: 'benchTension'; at: number; freq: number; gain: number; edge: boolean }
  /** One sixteenth of the tension's clock. `edge` ones fall between the others and are only heard near the flip. */
  | { kind: 'tock'; layer: 'benchTension'; at: number; gain: number; edge: boolean };

const E2 = 82.407;
const E4 = E2 * 4;
/** Semitones above E2 to a frequency. */
const low = (semis: number) => E2 * 2 ** (semis / 12);
/** Semitones above E4 to a frequency. */
const high = (semis: number) => E4 * 2 ** (semis / 12);

type ChordName = 'Em' | 'C' | 'D' | 'G' | 'Am' | 'Bm' | 'E5' | 'D5' | 'C5' | 'A5';

interface Chord {
  /** The bass note, in semitones above E2. */
  root: number;
  /** Notes the lead may use, low to high, in semitones above E4. */
  tones: readonly number[];
}

/** Every chord is spelled from E natural minor. The ones named with a 5 have no third: they are for The Wall. */
const CHORDS: Record<ChordName, Chord> = {
  Em: { root: 0, tones: [0, 3, 7, 10, 12] },
  C: { root: -4, tones: [0, 3, 8, 12, 15] },
  D: { root: -2, tones: [2, 5, 10, 14, 17] },
  G: { root: 3, tones: [3, 7, 10, 15, 19] },
  Am: { root: 5, tones: [0, 5, 8, 12, 17] },
  Bm: { root: 7, tones: [2, 7, 10, 14, 19] },
  E5: { root: 0, tones: [7, 12, 19, 24] },
  D5: { root: -2, tones: [5, 10, 17, 22] },
  C5: { root: -4, tones: [3, 8, 15, 20] },
  A5: { root: 5, tones: [0, 5, 12, 17] },
};

/** A bar of bass: [step 0 to 15, semitones above the chord's root (the root, its fifth or its octave), loudness, length in steps, 1 if only heard in a run]. */
type BassBar = readonly (readonly [number, number, number, number, 0 | 1])[];
/** A bar of clicks: [step, loudness, 0 for a hat or 1 for a rim, 1 if only heard in a run]. */
type ClickBar = readonly (readonly [number, number, 0 | 1, 0 | 1])[];
/** A lead phrase over two bars: [step 0 to 31, index into the chord's tones, loudness]. */
type Phrase = readonly (readonly [number, number, number])[];
/** The tension's blips: [step, loudness, 1 for an edge blip]. */
type PulseBar = readonly (readonly [number, number, 0 | 1])[];

type Density = 'rest' | 'sparse' | 'riff';

interface Section {
  chords: readonly [ChordName, ChordName, ChordName, ChordName];
  lead: Density;
}

interface Score {
  form: readonly Section[];
  bass: readonly BassBar[];
  /** Steps the kick lands on, with loudness. */
  kick: readonly (readonly [number, number])[];
  clicks: ClickBar;
  /** Extra clicks in the last bar of a section, all of them only heard in a run. */
  fill: ClickBar;
  phrases: Record<Exclude<Density, 'rest'>, readonly Phrase[]>;
  pulses: PulseBar;
  /** The blip's note and the note that grinds against it, in semitones above E4. */
  pulseNote: number;
  edgeNote: number;
  /** Sixteenths of the tension's clock: [step, loudness, 1 for an edge one]. */
  tocks: PulseBar;
}

const SIXTEENTHS: PulseBar = [
  [1, 0.5, 0], [3, 0.6, 0], [5, 0.5, 0], [7, 0.6, 0], [9, 0.5, 0], [11, 0.6, 0], [13, 0.5, 0], [15, 0.7, 0],
  [0, 0.5, 1], [2, 0.4, 1], [4, 0.5, 1], [6, 0.4, 1], [8, 0.5, 1], [10, 0.4, 1], [12, 0.5, 1], [14, 0.4, 1],
];

const SCORES: Record<ContractVariant, Score> = {
  // Act 1: the player attacks. Sixteenths, octave jumps, notes that land just ahead of the beat.
  attack: {
    form: [
      { chords: ['Em', 'Em', 'C', 'D'], lead: 'sparse' },
      { chords: ['Em', 'Em', 'C', 'D'], lead: 'riff' },
      { chords: ['Em', 'G', 'D', 'Am'], lead: 'riff' },
      { chords: ['Em', 'Em', 'C', 'D'], lead: 'rest' },
      { chords: ['C', 'D', 'Em', 'Em'], lead: 'riff' },
      { chords: ['Em', 'G', 'D', 'Am'], lead: 'sparse' },
      { chords: ['Am', 'C', 'D', 'Bm'], lead: 'riff' },
      { chords: ['Em', 'Em', 'Em', 'Em'], lead: 'rest' },
    ],
    bass: [
      [[0, 0, 1, 1, 0], [2, 0, 0.6, 1, 1], [3, 12, 0.7, 1, 1], [4, 0, 0.6, 1, 1], [6, 0, 0.8, 1, 0], [7, 12, 0.6, 1, 1], [8, 0, 0.9, 1, 0], [10, 0, 0.6, 1, 1], [11, 12, 0.7, 1, 1], [12, 0, 0.6, 1, 1], [14, 7, 0.8, 1, 0], [15, 12, 0.6, 1, 1]],
      [[0, 0, 1, 1, 0], [1, 0, 0.5, 1, 1], [3, 12, 0.8, 1, 0], [4, 0, 0.6, 1, 1], [6, 0, 0.7, 1, 1], [8, 0, 0.9, 1, 0], [9, 0, 0.5, 1, 1], [11, 12, 0.8, 1, 0], [12, 0, 0.6, 1, 1], [14, 7, 0.7, 1, 1], [15, 12, 0.6, 1, 1]],
      [[0, 0, 1, 1, 0], [3, 0, 0.6, 1, 1], [4, 12, 0.7, 1, 1], [6, 0, 0.8, 1, 0], [7, 0, 0.5, 1, 1], [8, 0, 0.7, 1, 1], [10, 0, 0.9, 1, 0], [11, 12, 0.6, 1, 1], [12, 0, 0.6, 1, 1], [13, 0, 0.5, 1, 1], [14, 7, 0.8, 1, 0]],
    ],
    kick: [[0, 1], [4, 0.85], [8, 0.95], [12, 0.85]],
    clicks: [[2, 0.7, 0, 0], [10, 0.7, 0, 0], [4, 0.6, 1, 0], [12, 0.7, 1, 1], [6, 0.7, 0, 1], [14, 0.7, 0, 1], [7, 0.4, 0, 1], [15, 0.4, 0, 1]],
    fill: [[11, 0.5, 1, 1], [13, 0.6, 1, 1], [14, 0.7, 1, 1], [15, 0.8, 1, 1]],
    phrases: {
      sparse: [
        [[0, 2, 1], [3, 1, 0.7], [14, 3, 0.8], [19, 2, 0.6]],
        [[6, 0, 0.9], [9, 2, 0.7], [22, 4, 0.8]],
        [[2, 3, 0.9], [11, 1, 0.7], [16, 2, 0.8], [27, 0, 0.6]],
        [[0, 4, 0.9], [7, 2, 0.7], [19, 3, 0.7]],
      ],
      riff: [
        [[0, 0, 1], [3, 2, 0.7], [6, 1, 0.8], [8, 3, 0.7], [11, 2, 0.8], [14, 4, 0.7], [16, 2, 0.9], [19, 1, 0.6], [22, 3, 0.8], [27, 2, 0.6]],
        [[0, 2, 1], [2, 0, 0.6], [5, 2, 0.8], [8, 4, 0.8], [11, 3, 0.6], [14, 2, 0.7], [18, 0, 0.8], [21, 2, 0.7], [24, 1, 0.8], [30, 3, 0.6]],
        [[3, 4, 0.9], [6, 2, 0.7], [9, 3, 0.8], [12, 1, 0.7], [16, 0, 0.9], [19, 2, 0.7], [22, 4, 0.8], [25, 3, 0.6], [28, 2, 0.7]],
        [[0, 1, 1], [3, 3, 0.7], [6, 0, 0.7], [10, 2, 0.8], [13, 4, 0.7], [16, 3, 0.9], [22, 1, 0.7], [25, 2, 0.6], [28, 0, 0.8]],
      ],
    },
    pulses: [[0, 0.9, 0], [2, 0.5, 0], [4, 0.7, 0], [6, 0.5, 0], [8, 0.9, 0], [10, 0.5, 0], [12, 0.7, 0], [14, 0.5, 0], [3, 0.6, 1], [7, 0.6, 1], [11, 0.6, 1], [13, 0.5, 1], [15, 0.7, 1]],
    // E, and the F a semitone above it.
    pulseNote: 12,
    edgeNote: 13,
    tocks: SIXTEENTHS,
  },
  // Act 2: the player defends. Every note is on the beat or halfway between two beats, and the major chords lead.
  defend: {
    form: [
      { chords: ['G', 'D', 'Em', 'C'], lead: 'sparse' },
      { chords: ['G', 'D', 'Em', 'C'], lead: 'riff' },
      { chords: ['Em', 'C', 'G', 'D'], lead: 'riff' },
      { chords: ['G', 'G', 'C', 'D'], lead: 'rest' },
      { chords: ['Em', 'C', 'G', 'D'], lead: 'sparse' },
      { chords: ['C', 'D', 'G', 'Em'], lead: 'riff' },
      { chords: ['G', 'D', 'Em', 'C'], lead: 'riff' },
      { chords: ['Em', 'Em', 'C', 'D'], lead: 'rest' },
    ],
    bass: [
      [[0, 0, 1, 2, 0], [2, 0, 0.6, 2, 1], [4, 0, 0.8, 2, 0], [6, 0, 0.6, 2, 1], [8, 0, 0.9, 2, 0], [10, 0, 0.6, 2, 1], [12, 0, 0.8, 2, 0], [14, 7, 0.6, 2, 1]],
      [[0, 0, 1, 2, 0], [2, 12, 0.6, 2, 1], [4, 0, 0.8, 2, 0], [6, 12, 0.6, 2, 1], [8, 0, 0.9, 2, 0], [10, 12, 0.6, 2, 1], [12, 0, 0.8, 2, 0], [14, 12, 0.6, 2, 1]],
    ],
    kick: [[0, 1], [4, 0.85], [8, 0.95], [12, 0.85]],
    clicks: [[0, 0.6, 0, 0], [4, 0.6, 0, 0], [8, 0.6, 0, 0], [12, 0.6, 0, 0], [2, 0.6, 0, 1], [6, 0.6, 0, 1], [10, 0.6, 0, 1], [14, 0.6, 0, 1], [4, 0.6, 1, 1], [12, 0.7, 1, 1]],
    fill: [],
    phrases: {
      sparse: [
        [[0, 0, 1], [8, 2, 0.7], [16, 1, 0.8], [24, 2, 0.7]],
        [[0, 1, 0.9], [8, 2, 0.7], [16, 0, 0.8], [24, 3, 0.7]],
        [[0, 0, 0.9], [16, 2, 0.8]],
      ],
      riff: [
        [[0, 0, 1], [4, 2, 0.7], [8, 1, 0.8], [12, 2, 0.7], [16, 0, 0.9], [20, 2, 0.7], [24, 1, 0.8], [28, 3, 0.7]],
        [[0, 0, 1], [4, 1, 0.7], [8, 2, 0.8], [12, 1, 0.7], [16, 0, 0.9], [20, 2, 0.7], [24, 3, 0.8], [28, 2, 0.7]],
        [[0, 2, 0.9], [2, 1, 0.6], [4, 0, 0.8], [8, 2, 0.8], [12, 1, 0.7], [16, 2, 0.9], [18, 3, 0.6], [20, 2, 0.8], [24, 1, 0.8]],
      ],
    },
    pulses: [[0, 0.9, 0], [4, 0.7, 0], [8, 0.9, 0], [12, 0.7, 0], [2, 0.6, 1], [6, 0.6, 1], [10, 0.6, 1], [14, 0.6, 1]],
    // B, and the C sharp a whole tone above it: strain, not alarm.
    pulseNote: 7,
    edgeNote: 9,
    tocks: [[2, 0.5, 0], [6, 0.6, 0], [10, 0.5, 0], [14, 0.6, 0], [0, 0.4, 1], [4, 0.4, 1], [8, 0.4, 1], [12, 0.4, 1]],
  },
  // The Wall: bare fifths, half the notes, and a long way from one to the next.
  wall: {
    form: [
      { chords: ['E5', 'E5', 'D5', 'E5'], lead: 'sparse' },
      { chords: ['E5', 'C5', 'D5', 'E5'], lead: 'rest' },
      { chords: ['A5', 'E5', 'C5', 'D5'], lead: 'sparse' },
      { chords: ['E5', 'D5', 'E5', 'E5'], lead: 'riff' },
      { chords: ['E5', 'E5', 'C5', 'D5'], lead: 'rest' },
      { chords: ['C5', 'D5', 'E5', 'E5'], lead: 'sparse' },
      { chords: ['A5', 'C5', 'D5', 'E5'], lead: 'riff' },
      { chords: ['E5', 'E5', 'E5', 'E5'], lead: 'rest' },
    ],
    bass: [
      [[0, 0, 1, 5, 0], [8, 0, 0.7, 2, 1], [11, 12, 0.6, 1, 1]],
      [[0, 0, 1, 7, 0], [12, 0, 0.7, 3, 1]],
      [[0, 0, 1, 3, 0], [6, 0, 0.6, 2, 1], [8, 7, 0.7, 4, 1]],
    ],
    kick: [[0, 1], [10, 0.7]],
    clicks: [[4, 0.6, 0, 0], [12, 0.7, 1, 0], [8, 0.5, 0, 1], [14, 0.5, 0, 1]],
    fill: [],
    phrases: {
      sparse: [[[4, 2, 0.9]], [[0, 1, 0.8], [20, 3, 0.6]], [[12, 0, 0.8]], [[8, 3, 0.7], [26, 1, 0.6]]],
      riff: [
        [[0, 0, 0.9], [10, 2, 0.7], [20, 1, 0.7]],
        [[4, 3, 0.8], [14, 1, 0.7], [24, 2, 0.6]],
      ],
    },
    pulses: [[0, 0.9, 0], [8, 0.7, 0], [4, 0.6, 1], [12, 0.6, 1], [14, 0.5, 1]],
    // B an octave up, and the C a semitone above it.
    pulseNote: 19,
    edgeNote: 20,
    tocks: [[2, 0.5, 0], [6, 0.5, 0], [10, 0.5, 0], [14, 0.6, 0], [3, 0.4, 1], [7, 0.4, 1], [11, 0.4, 1], [15, 0.5, 1]],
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
  if (section.lead === 'rest') return [-1, -1, -1, -1];
  const pool = score.phrases[section.lead];
  const rand = rng(sectionNumber * 7919 + SEEDS[variant]);
  let last = -1;
  return section.chords.map(() => {
    // Now and then a phrase is left out, so no section is wall to wall.
    const rests = rand() < (section.lead === 'sparse' ? 0.3 : 0.12);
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
  return { name, root: low(CHORDS[name].root) };
}

/** Every lead phrase a variant can play on a chord, as frequencies in order. For tests that compare melodies. */
export function contractPhrases(variant: ContractVariant): number[][] {
  const score = SCORES[variant];
  const chords = [...new Set(score.form.flatMap((s) => s.chords))];
  return chords.flatMap((name) => [...score.phrases.sparse, ...score.phrases.riff].map((p) => p.map(([, tone]) => high(CHORDS[name].tones[tone % CHORDS[name].tones.length]))));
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

  const bass = score.bass[Math.floor(rand() * score.bass.length)];
  for (const [step, above, loud, len, run] of bass) {
    events.push({ kind: 'bass', layer: 'benchBass', at: step * CONTRACT_STEP, freq: low(chord.root + above), dur: len * CONTRACT_STEP, gain: loud, run: run === 1 });
  }

  for (const [step, loud] of score.kick) events.push({ kind: 'kick', layer: 'benchKick', at: step * CONTRACT_STEP, gain: loud });

  const clicks = inSection === CONTRACT_SECTION_BARS - 1 ? [...score.clicks, ...score.fill] : score.clicks;
  for (const [step, loud, rim, run] of clicks) {
    events.push({ kind: 'click', layer: 'benchClick', at: step * CONTRACT_STEP, gain: loud, tone: rim === 1 ? 'rim' : 'hat', run: run === 1 });
  }

  const choice = phraseChoices(variant, sectionNumber)[pair];
  if (choice >= 0) {
    const offset = first ? 0 : CONTRACT_STEPS_PER_BAR;
    for (const [step, tone, loud] of score.phrases[section.lead as Exclude<Density, 'rest'>][choice]) {
      if (step < offset || step >= offset + CONTRACT_STEPS_PER_BAR) continue;
      events.push({ kind: 'lead', layer: 'benchLead', at: (step - offset) * CONTRACT_STEP, freq: high(chord.tones[tone % chord.tones.length]), gain: loud * (0.85 + rand() * 0.15) });
    }
  }

  for (const [step, loud, edge] of score.pulses) {
    events.push({ kind: 'pulse', layer: 'benchTension', at: step * CONTRACT_STEP, freq: high(edge === 1 ? score.edgeNote : score.pulseNote), gain: loud, edge: edge === 1 });
  }
  for (const [step, loud, edge] of score.tocks) {
    events.push({ kind: 'tock', layer: 'benchTension', at: step * CONTRACT_STEP, gain: loud, edge: edge === 1 });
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
  /** How much of the notes that belong to a run are let through, 0 to 1. */
  run: number;
  /** The grinding note and the sixteenths between the sixteenths, 0 to 1. */
  edge: number;
  /** How far the bass's own filter is opened, 0 to 1. */
  bright: number;
}

/** How much of the tension each variant lets through. Defending stays more composed, The Wall colder still. */
const TENSION: Record<ContractVariant, number> = { attack: 1, defend: 0.8, wall: 0.7 };

/**
 * The mix for a phase. `intensity` is how far the lock bit has leaked toward
 * its flip, 0 to 1, and only matters while a run is going.
 */
export function contractMix(phase: ContractPhase, intensity: number, variant: ContractVariant): ContractMix {
  const x = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0));
  const quiet = { benchBass: 0, benchKick: 0, benchClick: 0, benchLead: 0, benchTension: 0, benchResolve: 1 };
  switch (phase) {
    case 'planning':
      // The bones of the track: no kick, and only the notes that do not belong to a run.
      return { level: 0.8, cutoff: 5000, layers: { ...quiet, benchBass: 0.75, benchClick: 0.8, benchLead: 1 }, run: 0, edge: 0, bright: 0 };
    case 'running': {
      const press = TENSION[variant];
      return {
        level: 0.85 + 0.15 * x,
        cutoff: 5200 + 6800 * x,
        layers: { ...quiet, benchBass: 1, benchKick: 0.85 + 0.15 * x, benchClick: 0.85 + 0.15 * x, benchLead: 0.8, benchTension: press * (0.12 + 0.88 * x ** 1.3) },
        run: 1,
        edge: press * Math.max(0, (x - 0.55) / 0.45) ** 2,
        bright: x,
      };
    }
    case 'paused':
      // Still there, but in the next room.
      return { level: 0.42, cutoff: 480, layers: { ...quiet, benchBass: 0.8, benchClick: 0.35, benchLead: 0.25 }, run: 0, edge: 0, bright: 0 };
    case 'won':
      // The beat stops dead. What is left is the resolution.
      return { level: 0.8, cutoff: 5200, layers: quiet, run: 0, edge: 0, bright: 0 };
    case 'failed':
      // Everything drops out.
      return { level: 0.8, cutoff: 1800, layers: quiet, run: 0, edge: 0, bright: 0 };
  }
}

/** Seconds after a result before the planning bed comes back. */
export const RESULT_HOLD: Record<'won' | 'failed', number> = { won: 4.5, failed: 3.2 };
