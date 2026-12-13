/**
 * The music of a contract, as a score. Nothing here makes a sound: this file
 * decides which notes happen in which bar and how much of each layer a
 * moment of the run should hear, and contractPlayer.ts turns that into audio.
 *
 * It belongs to the same soundtrack as the title theme and is played on the
 * same instruments: a low drone, held chords, a struck glass melody and the
 * soft tick of a hammer across the room. It is its own piece all the same.
 *
 *  - The title is in D minor. This is in A minor, the key a fifth above,
 *    which shares six of its seven notes. Going in to a contract is a step
 *    away from home, and coming back to the title is the step home.
 *  - The title drifts at 56 beats a minute and its tick comes and goes. This
 *    moves at 83, and the tick is its backbone: a steady pulse that never
 *    stops, on the first and third beat of every bar.
 *  - The melody is its own. Where the title's moves by step, this one taps:
 *    a note struck two or three times, the way a row is hammered, and then
 *    a leap. Once in each cycle it opens with the three rising notes that
 *    open the title's melody, and then goes its own way.
 *
 * It follows the run by tightening, not by getting louder:
 *
 *  - Planning is sparse: the drone, the chords, the slow pulse and the
 *    melody.
 *  - A run fills it in: the other two beats of the bar, and a higher note
 *    in each chord.
 *  - As the lock bit leaks the pulse divides, into eighths and then into
 *    sixteenths, the tick climbs in pitch as a draining cell does in the
 *    title, and the filters open. A refresh fills the bit back up and all of
 *    it lets go at once.
 *
 * Three variants on the one piece. Act 1 pushes, with notes that land
 * between the beats. Act 2, where the player defends, leans on the major
 * chords of the key and puts every note on a beat. The Wall has no thirds
 * in its chords, a hollow tone, a bell for a melody and long gaps.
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
  instruments: ['drone', 'held chords', 'melody', 'tick'],
} as const;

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
  /** One held chord tone. `run` tones are only heard while a run is going. */
  | { kind: 'pad'; layer: 'benchPad'; at: number; freq: number; dur: number; gain: number; run: boolean }
  /** One melody note. */
  | { kind: 'note'; layer: 'benchMelody'; at: number; freq: number; dur: number; gain: number }
  /** One soft strike of the pulse. */
  | { kind: 'tick'; layer: 'benchPulse' | 'benchTension'; at: number; gain: number; tier: Tier; high: boolean };

/** A natural minor, as semitones above A. */
const SCALE = [0, 2, 3, 5, 7, 8, 10];
const A4 = 440;
const A2 = 110;

/** Frequency of a scale degree. 0 is A4, 7 is A5, -3 is E4. */
export function contractDegree(degree: number): number {
  const octave = Math.floor(degree / 7);
  const semis = SCALE[((degree % 7) + 7) % 7] + 12 * octave;
  return A4 * 2 ** (semis / 12);
}

const semi = (n: number) => A2 * 2 ** (n / 12);

type ChordName = 'Am' | 'F' | 'Dm' | 'C' | 'G' | 'Em' | 'Esus' | 'A5' | 'G5' | 'F5' | 'E5' | 'D5';

interface Chord {
  /** The held tones, as semitones above A2. */
  tones: readonly number[];
  /** One more, higher, that a run adds. */
  more: number;
}

/** Act 1 voices every chord over the A of the drone, as the title voices its own over D. */
const OVER_A: Partial<Record<ChordName, Chord>> = {
  // The home chord closes on its own root, so A is the note heard most.
  Am: { tones: [0, 7, 15], more: 24 },
  F: { tones: [0, 8, 15], more: 20 },
  Dm: { tones: [0, 5, 8, 12], more: 17 },
  C: { tones: [3, 7, 10], more: 15 },
  G: { tones: [2, 5, 10], more: 17 },
  Em: { tones: [7, 10, 14], more: 19 },
  Esus: { tones: [2, 7, 12], more: 19 },
};
/** Act 2 sets each chord on its own root, higher up: plainer and warmer. */
const ROOTED: Partial<Record<ChordName, Chord>> = {
  Am: { tones: [0, 7, 15], more: 19 },
  F: { tones: [8, 12, 15], more: 20 },
  Dm: { tones: [5, 12, 20], more: 24 },
  C: { tones: [3, 10, 15], more: 19 },
  G: { tones: [10, 14, 17], more: 22 },
};
/** The Wall has no thirds: every chord is a note, its fifth and its octave. */
const BARE: Partial<Record<ChordName, Chord>> = {
  A5: { tones: [0, 7, 12], more: 24 },
  G5: { tones: [-2, 5, 10], more: 17 },
  F5: { tones: [-4, 3, 8], more: 15 },
  E5: { tones: [-5, 2, 7], more: 14 },
  D5: { tones: [5, 12, 17], more: 24 },
};

/** A melody note: [step within the two bar phrase, scale degree, length in steps]. */
type Motif = readonly (readonly [number, number, number])[];
type Pools = Partial<Record<ChordName, readonly Motif[]>>;

/**
 * The nod to the title. Its melody opens on three notes rising by step, long,
 * short, long. This is the same three in this key and at this pace, heard
 * once in a cycle, and then it leaps away and taps where the title would
 * have gone on.
 */
const NOD: Motif = [[4, 0, 8], [12, 1, 4], [16, 2, 6], [22, 4, 4], [26, 4, 6]];

/**
 * Act 1. Short phrases for each chord, two bars long and mostly silence. The
 * first of each is the piece's own figure: one note struck three times, a
 * dotted eighth apart, and then a rise.
 */
const ATTACK_MOTIFS: Pools = {
  Am: [
    [[0, -3, 3], [3, -3, 3], [6, -3, 4], [12, 0, 14]],
    [[2, 0, 4], [8, 0, 4], [14, 2, 6], [22, 1, 10]],
    [[0, -3, 6], [6, -1, 6], [12, 0, 6], [20, 0, 10]],
    [[4, 2, 3], [7, 2, 5], [16, 4, 12]],
    [[8, -3, 8], [16, 1, 14]],
  ],
  F: [
    [[0, -2, 3], [3, -2, 3], [6, -2, 4], [12, 0, 14]],
    [[2, 2, 4], [8, 2, 4], [14, 0, 6], [22, 2, 10]],
    [[0, 0, 6], [6, 2, 6], [12, 2, 12]],
    [[8, -2, 8], [16, 2, 14]],
  ],
  Dm: [
    [[0, -4, 3], [3, -4, 3], [6, -4, 4], [12, -2, 14]],
    [[2, 0, 4], [8, 0, 4], [14, 3, 6], [22, 2, 10]],
    [[0, -2, 6], [6, 0, 6], [12, 0, 12]],
    [[4, 3, 3], [7, 3, 5], [16, 0, 12]],
  ],
  C: [
    [[0, -3, 3], [3, -3, 3], [6, -3, 4], [12, -1, 14]],
    [[2, -1, 4], [8, -1, 4], [14, 2, 6], [22, 4, 10]],
    [[0, 2, 6], [6, 4, 6], [12, 4, 12]],
  ],
  G: [
    [[0, -1, 3], [3, -1, 3], [6, -1, 4], [12, 1, 14]],
    [[2, 1, 4], [8, 1, 4], [14, 3, 6], [22, 1, 10]],
    [[0, -4, 6], [6, -1, 6], [12, -1, 12]],
  ],
  Em: [
    [[0, -3, 3], [3, -3, 3], [6, -3, 4], [12, -1, 6], [20, 1, 10]],
    [[2, 1, 4], [8, 1, 4], [14, -1, 6], [22, -3, 10]],
    [[4, -3, 8], [14, 1, 14]],
  ],
  Esus: [
    [[0, -3, 3], [3, -3, 3], [6, -3, 4], [12, 0, 6], [20, 1, 10]],
    [[2, 1, 4], [8, 1, 4], [14, 0, 14]],
    [[0, 0, 8], [10, 1, 8], [20, 1, 10]],
  ],
};

/** Act 2. The same tapping, slowed to half notes, and every one of them on a beat. */
const DEFEND_MOTIFS: Pools = {
  F: [
    [[0, 0, 8], [8, 0, 8], [16, 2, 16]],
    [[0, 2, 8], [8, -2, 8], [16, -2, 16]],
    [[8, 0, 8], [16, 0, 8], [24, -2, 8]],
  ],
  C: [
    [[0, -1, 8], [8, -1, 8], [16, 2, 16]],
    [[0, 2, 8], [8, -1, 8], [16, -1, 16]],
    [[8, -3, 8], [16, -3, 8], [24, -1, 8]],
  ],
  G: [
    [[0, 1, 8], [8, 1, 8], [16, 3, 16]],
    [[0, 3, 8], [8, -1, 8], [16, -1, 16]],
    [[8, -1, 8], [16, -1, 8], [24, 1, 8]],
  ],
  Am: [
    [[0, 0, 8], [8, 0, 8], [16, 4, 16]],
    [[0, 4, 8], [8, 0, 8], [16, 0, 16]],
    [[8, -3, 8], [16, -3, 8], [24, 0, 8]],
  ],
  Dm: [
    [[0, 0, 8], [8, 0, 8], [16, 3, 16]],
    [[0, 3, 8], [8, 0, 8], [16, 0, 16]],
    [[8, -2, 8], [16, -2, 8], [24, 0, 8]],
  ],
};

/** The Wall. A bell, high up: one note tolled twice, or a fall of a fourth. Never a third. */
const WALL_MOTIFS: Pools = {
  A5: [
    [[4, 4, 12], [20, 4, 10]],
    [[0, 7, 10], [12, 4, 16]],
    [[8, 0, 6], [14, 0, 14]],
  ],
  G5: [
    [[4, 3, 12], [20, 3, 10]],
    [[0, 6, 10], [12, 3, 16]],
  ],
  F5: [
    [[4, 2, 12], [20, 2, 10]],
    [[0, 5, 10], [12, 2, 16]],
  ],
  E5: [
    [[4, 1, 12], [20, 1, 10]],
    [[0, 4, 10], [12, 1, 16]],
  ],
  D5: [
    [[4, 0, 12], [20, 0, 10]],
    [[0, 3, 10], [12, 0, 16]],
  ],
};

/** A strike of the pulse: [step, loudness 0 to 1, tier, 1 for the higher of the two rows]. */
type Strike = readonly [number, number, Tier, 0 | 1];

/** What a section adds to the backbone, so no two stretches tick quite alike. It is always soft, and always tier 0. */
type Lilt = 'plain' | 'pickup' | 'lilt';
const LILTS: Record<Lilt, readonly Strike[]> = {
  plain: [],
  pickup: [[14, 0.45, 0, 0]],
  lilt: [[6, 0.4, 0, 0]],
};

interface Section {
  /** One chord for every two bars. */
  chords: readonly [ChordName, ChordName, ChordName, ChordName];
  /** Chance that a two bar phrase has melody in it. */
  melody: number;
  lilt: Lilt;
  /** Where the drone's filter and its fifth drift to. */
  cutoff: number;
  fifth: number;
  pad: number;
  /** The first phrase of this section is the nod to the title. */
  nod?: boolean;
}

interface Score {
  form: readonly Section[];
  chords: Partial<Record<ChordName, Chord>>;
  motifs: Pools;
  pulse: readonly Strike[];
}

const SCORES: Record<ContractVariant, Score> = {
  // Act 1: the player attacks. It opens nearly empty, builds, breathes in the middle with no melody, builds again and thins out.
  attack: {
    form: [
      { chords: ['Am', 'Am', 'F', 'Am'], melody: 0, lilt: 'plain', cutoff: 180, fifth: 0.2, pad: 0.8 },
      { chords: ['Am', 'G', 'F', 'Em'], melody: 0.6, lilt: 'plain', cutoff: 210, fifth: 0.4, pad: 0.9, nod: true },
      { chords: ['Am', 'C', 'Dm', 'Esus'], melody: 1, lilt: 'pickup', cutoff: 240, fifth: 0.7, pad: 1 },
      { chords: ['F', 'G', 'Am', 'Am'], melody: 0.5, lilt: 'lilt', cutoff: 260, fifth: 0.9, pad: 1 },
      { chords: ['Dm', 'Am', 'F', 'Esus'], melody: 0, lilt: 'plain', cutoff: 200, fifth: 1, pad: 1.1 },
      { chords: ['Am', 'G', 'F', 'Em'], melody: 1, lilt: 'pickup', cutoff: 250, fifth: 0.6, pad: 1 },
      { chords: ['Dm', 'F', 'C', 'G'], melody: 0.8, lilt: 'lilt', cutoff: 270, fifth: 0.8, pad: 1 },
      { chords: ['Am', 'Em', 'F', 'Am'], melody: 0.3, lilt: 'plain', cutoff: 190, fifth: 0.3, pad: 0.85 },
    ],
    chords: OVER_A,
    motifs: ATTACK_MOTIFS,
    pulse: [
      [0, 1, 0, 0], [8, 0.8, 0, 0],
      [4, 0.7, 1, 0], [12, 0.7, 1, 0],
      // The eighths are the row on the other side.
      [2, 0.5, 2, 1], [6, 0.5, 2, 1], [10, 0.5, 2, 1], [14, 0.55, 2, 1],
      [1, 0.3, 3, 1], [3, 0.35, 3, 1], [5, 0.3, 3, 1], [7, 0.35, 3, 1], [9, 0.3, 3, 1], [11, 0.35, 3, 1], [13, 0.3, 3, 1], [15, 0.4, 3, 1],
    ],
  },
  // Act 2: the player defends. The major chords of the key lead, the pulse never varies, and it divides once and no further.
  defend: {
    form: [
      { chords: ['F', 'C', 'Am', 'Am'], melody: 0, lilt: 'plain', cutoff: 190, fifth: 0.4, pad: 0.85 },
      { chords: ['F', 'C', 'G', 'Am'], melody: 0.6, lilt: 'plain', cutoff: 210, fifth: 0.5, pad: 0.95 },
      { chords: ['Am', 'F', 'C', 'G'], melody: 1, lilt: 'plain', cutoff: 230, fifth: 0.7, pad: 1 },
      { chords: ['Dm', 'Am', 'F', 'C'], melody: 0.5, lilt: 'plain', cutoff: 240, fifth: 0.8, pad: 1 },
      { chords: ['F', 'G', 'Am', 'Am'], melody: 0, lilt: 'plain', cutoff: 200, fifth: 0.9, pad: 1.1 },
      { chords: ['C', 'G', 'Am', 'F'], melody: 1, lilt: 'plain', cutoff: 230, fifth: 0.6, pad: 1 },
      { chords: ['F', 'C', 'G', 'Am'], melody: 0.8, lilt: 'plain', cutoff: 240, fifth: 0.7, pad: 1 },
      { chords: ['Dm', 'F', 'Am', 'Am'], melody: 0.3, lilt: 'plain', cutoff: 195, fifth: 0.4, pad: 0.9 },
    ],
    chords: ROOTED,
    motifs: DEFEND_MOTIFS,
    pulse: [
      [0, 1, 0, 0], [8, 0.85, 0, 0],
      [4, 0.75, 1, 0], [12, 0.75, 1, 0],
      [2, 0.45, 2, 0], [6, 0.45, 2, 0], [10, 0.45, 2, 0], [14, 0.45, 2, 0],
    ],
  },
  // The Wall: bare fifths over a drone that is mostly fifth, half the strikes, and a long way from one bell to the next.
  wall: {
    form: [
      { chords: ['A5', 'A5', 'G5', 'A5'], melody: 0, lilt: 'plain', cutoff: 150, fifth: 0.9, pad: 0.8 },
      { chords: ['A5', 'F5', 'G5', 'A5'], melody: 0.5, lilt: 'plain', cutoff: 165, fifth: 1.1, pad: 0.9 },
      { chords: ['D5', 'A5', 'F5', 'E5'], melody: 0.7, lilt: 'plain', cutoff: 180, fifth: 1.2, pad: 1 },
      { chords: ['A5', 'G5', 'A5', 'A5'], melody: 0, lilt: 'plain', cutoff: 160, fifth: 1.3, pad: 1 },
      { chords: ['F5', 'G5', 'A5', 'A5'], melody: 0.6, lilt: 'plain', cutoff: 175, fifth: 1.1, pad: 1 },
      { chords: ['D5', 'F5', 'E5', 'A5'], melody: 0.8, lilt: 'plain', cutoff: 185, fifth: 1.2, pad: 1 },
      { chords: ['A5', 'A5', 'F5', 'G5'], melody: 0.4, lilt: 'plain', cutoff: 170, fifth: 1, pad: 0.9 },
      { chords: ['A5', 'E5', 'A5', 'A5'], melody: 0, lilt: 'plain', cutoff: 150, fifth: 0.9, pad: 0.8 },
    ],
    chords: BARE,
    motifs: WALL_MOTIFS,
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

/** The phrase for each pair of bars in a section, or null for none. Decided once per section, so both bars of a phrase agree. */
function phrases(variant: ContractVariant, sectionNumber: number): (Motif | null)[] {
  const score = SCORES[variant];
  const section = score.form[sectionNumber % score.form.length];
  const rand = rng(sectionNumber * 7919 + SEEDS[variant]);
  let last = -1;
  return section.chords.map((chord, i) => {
    const pool = score.motifs[chord]!;
    const play = rand() < section.melody;
    let pick = Math.floor(rand() * pool.length);
    if (pick === last) pick = (pick + 1) % pool.length;
    // Heard once in each time round the form, and always in the same place.
    if (section.nod && i === 0) return NOD;
    // A melodic section never opens on silence: its first phrase always speaks.
    const speaks = play || (section.melody >= 0.5 && i === 0);
    if (!speaks) return null;
    last = pick;
    return pool[pick];
  });
}

/** The chord under a bar. */
export function contractChord(variant: ContractVariant, bar: number): string {
  const score = SCORES[variant];
  const section = score.form[Math.floor(bar / CONTRACT_SECTION_BARS) % score.form.length];
  return section.chords[Math.floor((bar % CONTRACT_SECTION_BARS) / 2)];
}

const pitches = (motif: Motif) => motif.map(([, degree]) => contractDegree(degree));

/** Every phrase a variant's melody can play, as frequencies in order. For tests that compare melodies. */
export function contractPhrases(variant: ContractVariant): number[][] {
  const score = SCORES[variant];
  const all = Object.values(score.motifs).flatMap((pool) => pool.map(pitches));
  return score.form.some((s) => s.nod) ? [...all, pitches(NOD)] : all;
}

/** The one phrase that opens the way the title's melody does. */
export function contractNod(): number[] {
  return pitches(NOD);
}

/** Everything that starts in one bar. Times are seconds from the start of the bar. */
export function composeContractBar(variant: ContractVariant, bar: number): ContractEvent[] {
  const score = SCORES[variant];
  const sectionNumber = Math.floor(bar / CONTRACT_SECTION_BARS);
  const section = score.form[sectionNumber % score.form.length];
  const inSection = bar % CONTRACT_SECTION_BARS;
  const pair = Math.floor(inSection / 2);
  const firstOfPhrase = inSection % 2 === 0;
  const chord = score.chords[section.chords[pair]]!;
  const rand = rng(bar * 104729 + SEEDS[variant]);
  const events: ContractEvent[] = [];

  events.push({ kind: 'drone', layer: 'benchDrone', at: 0, cutoff: section.cutoff, fifth: section.fifth });

  if (firstOfPhrase) {
    // The chord swells in and is held for both bars. A run adds one more tone on top.
    for (const s of chord.tones) events.push({ kind: 'pad', layer: 'benchPad', at: 0, freq: semi(s), dur: CONTRACT_BAR * 2, gain: Math.min(1, section.pad * 0.9), run: false });
    events.push({ kind: 'pad', layer: 'benchPad', at: 0, freq: semi(chord.more), dur: CONTRACT_BAR * 2, gain: 0.6, run: true });
  }

  const motif = phrases(variant, sectionNumber)[pair];
  if (motif) {
    const offset = firstOfPhrase ? 0 : CONTRACT_STEPS_PER_BAR;
    for (const [step, degree, len] of motif) {
      if (step < offset || step >= offset + CONTRACT_STEPS_PER_BAR) continue;
      events.push({
        kind: 'note',
        layer: 'benchMelody',
        at: (step - offset) * CONTRACT_STEP,
        freq: contractDegree(degree),
        dur: Math.max(1.3, len * CONTRACT_STEP * 1.6),
        gain: 0.8 + rand() * 0.2,
      });
    }
  }

  // The pulse is the backbone. It is written out in full in every bar, and the run decides how much of it is heard.
  // Only the very first bar of the piece is without it: drone and chord alone.
  if (bar > 0) {
    // What a section adds takes the place of whatever the pulse had on that step, so no two strikes land together.
    const added = LILTS[section.lilt];
    const written = score.pulse.filter(([step]) => !added.some(([taken]) => taken === step));
    for (const [step, loud, tier, high] of [...written, ...added]) {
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
  /** How much of what a run adds is let through: the other two beats, the higher tone in each chord. 0 to 1. */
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
      // Sparse: the drone, the chords, the slow pulse and the melody.
      return { level: 0.8, cutoff: 2400, layers: { ...none, benchDrone: 0.9, benchPad: 0.85, benchMelody: 1, benchPulse: 0.9 }, ...still };
    case 'running': {
      const press = TENSION[variant];
      return {
        level: 0.86 - LEVEL_TRIM * x,
        cutoff: 2800 + 5200 * x,
        layers: { ...none, benchDrone: 1, benchPad: 1, benchMelody: 0.8, benchPulse: 1, benchTension: 1 },
        run: 1,
        tight: press * smooth(clamp01((x - 0.12) / 0.4)),
        edge: press * clamp01((x - 0.55) / 0.45) ** 2,
        bright: x,
      };
    }
    case 'paused':
      // Still there, but in the next room.
      return { level: 0.42, cutoff: 420, layers: { ...none, benchDrone: 0.8, benchPad: 0.6, benchMelody: 0.2, benchPulse: 0.4 }, ...still };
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
