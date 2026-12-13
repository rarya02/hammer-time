/**
 * The title theme, as a score. Nothing here makes a sound: this file decides
 * which notes happen in which bar, and musicPlayer.ts turns them into audio.
 *
 * The piece is in D minor over a low D drone. It is built so it can loop for
 * minutes without wearing thin:
 *
 *  - A bar is 16 steps. Four bars are 64 steps, the same as the chip's
 *    refresh window, and the tick follows the game: it climbs in pitch
 *    through the window as if a cell were draining, a soft sweep tops it
 *    back up, and it starts again.
 *  - Eight bars are a section. Each section has its own chords, its own
 *    kind of tick (a slow pulse, a steady hammer, two rows in turn, a short
 *    burst, or none) and its own amount of melody, including none at all.
 *  - Eight sections are a cycle of about four and a half minutes. The
 *    melody phrases inside a section are picked from a small pool with a
 *    seeded generator, so the next cycle has the same shape and different
 *    notes.
 */

/** Seconds per step (a sixteenth note). */
export const STEP = 0.27;
export const STEPS_PER_BAR = 16;
export const BAR = STEP * STEPS_PER_BAR;
/** Bars per refresh window: 4 x 16 = 64 steps. */
export const WINDOW_BARS = 4;
export const SECTION_BARS = 8;

/** What the piece is, in words. A test holds the contract music against it. */
export const TITLE_THEME = {
  tonic: 'D',
  mode: 'minor',
  bpm: 60 / (STEP * 4),
  instruments: ['drone', 'held chords', 'melody', 'tick'],
} as const;

export const MUSIC_LAYERS = ['musicDrone', 'musicPad', 'musicMelody', 'musicTick'] as const;
export type MusicLayer = (typeof MUSIC_LAYERS)[number];

export type MusicEvent =
  /** Where the drone should drift to over this bar. */
  | { kind: 'drone'; layer: 'musicDrone'; at: number; cutoff: number; fifth: number }
  /** One held chord tone. */
  | { kind: 'pad'; layer: 'musicPad'; at: number; freq: number; dur: number; gain: number }
  /** One melody note. */
  | { kind: 'note'; layer: 'musicMelody'; at: number; freq: number; dur: number; gain: number }
  /** One soft strike. `drain` is how far through the refresh window it lands, 0 to 1. */
  | { kind: 'tick'; layer: 'musicTick'; at: number; drain: number; gain: number; high: boolean }
  /** The refresh at the end of a window. */
  | { kind: 'sweep'; layer: 'musicTick'; at: number; dur: number; gain: number };

/** D natural minor, as semitones above D. */
const SCALE = [0, 2, 3, 5, 7, 8, 10];
const D4 = 293.665;
const D3 = D4 / 2;

/** Frequency of a scale degree. 0 is D4, 7 is D5, -3 is A3. */
export function degreeFreq(degree: number): number {
  const octave = Math.floor(degree / 7);
  const semis = SCALE[((degree % 7) + 7) % 7] + 12 * octave;
  return D4 * 2 ** (semis / 12);
}

const semi = (n: number) => D3 * 2 ** (n / 12);

type Chord = 'Dm' | 'Bb' | 'Gm' | 'F' | 'C' | 'Asus';

/** Pad voicings, as semitones above D3. Every chord sits over the D drone. */
const VOICINGS: Record<Chord, number[]> = {
  Dm: [0, 7, 15],
  Bb: [0, 8, 15],
  Gm: [0, 5, 8, 12],
  F: [3, 7, 10],
  C: [2, 5, 10],
  Asus: [2, 7, 12],
};

/** A melody note: [step within the two bar phrase, scale degree, length in steps]. */
type Motif = readonly (readonly [number, number, number])[];

/**
 * Short phrases for each chord, two bars long and mostly silence. Each
 * starts or lands on a chord tone, so any of them sits on its chord.
 */
const MOTIFS: Record<Chord, Motif[]> = {
  Dm: [
    [[0, 4, 6], [6, 2, 4], [10, 1, 6], [16, 0, 12]],
    [[0, 0, 4], [4, 2, 4], [8, 4, 14]],
    [[2, 7, 12], [14, 6, 4], [18, 4, 12]],
    [[0, 2, 3], [3, 1, 3], [6, 0, 10], [20, -3, 10]],
    [[8, 4, 16]],
    [[4, 0, 6], [12, 1, 4], [16, 2, 12]],
  ],
  Bb: [
    [[0, 2, 6], [6, 3, 4], [10, 4, 6], [16, 5, 12]],
    [[0, 7, 8], [8, 5, 6], [14, 4, 6], [20, 2, 10]],
    [[4, 5, 14], [18, 4, 4], [22, 2, 8]],
    [[0, 0, 8], [12, 2, 12]],
  ],
  Gm: [
    [[0, 3, 4], [4, 5, 4], [8, 4, 8], [16, 3, 12]],
    [[0, 7, 6], [6, 5, 6], [12, 3, 8], [20, 4, 10]],
    [[8, 5, 12], [20, 3, 10]],
    [[2, 0, 6], [10, 3, 14]],
  ],
  F: [
    [[0, 6, 6], [6, 4, 4], [10, 3, 6], [16, 2, 12]],
    [[2, 4, 6], [8, 6, 8], [16, 7, 14]],
    [[6, 2, 18]],
  ],
  C: [
    [[0, 1, 4], [4, 3, 4], [8, 6, 14], [22, 5, 8]],
    [[0, 3, 14], [14, 1, 6], [20, 0, 10]],
    [[4, 6, 16]],
  ],
  Asus: [
    [[0, 1, 12], [12, 0, 4], [16, 1, 8], [24, 4, 8]],
    [[0, 4, 8], [8, 3, 4], [12, 1, 16]],
    [[4, 8, 16], [20, 7, 10]],
  ],
};

type TickKind = 'none' | 'pulse' | 'hammer' | 'double' | 'burst';

/** A strike: [step, loudness 0 to 1, 1 for the higher of the two rows]. */
const TICKS: Record<TickKind, readonly (readonly [number, number, number])[]> = {
  none: [],
  pulse: [[0, 1, 0], [8, 0.6, 0]],
  hammer: [[0, 1, 0], [4, 0.6, 0], [8, 0.8, 0], [12, 0.6, 0]],
  double: [[0, 1, 0], [2, 0.7, 1], [4, 0.8, 0], [6, 0.7, 1], [8, 0.9, 0], [10, 0.7, 1]],
  burst: [[0, 1, 0], [1, 0.5, 0], [2, 0.6, 0], [3, 0.5, 0], [8, 0.9, 0], [9, 0.5, 0], [10, 0.6, 0]],
};

interface Section {
  /** One chord for every two bars. */
  chords: readonly [Chord, Chord, Chord, Chord];
  /** Chance that a two bar phrase has melody in it. */
  melody: number;
  tick: TickKind;
  /** Move the melody up an octave when the phrase allows it. */
  high?: boolean;
  /** Where the drone's filter and its fifth drift to. */
  cutoff: number;
  fifth: number;
  pad: number;
}

/**
 * The shape of one cycle. It opens nearly empty, builds to a steady hammer,
 * breathes in the middle with no tick at all, builds again and thins out.
 */
const FORM: Section[] = [
  { chords: ['Dm', 'Bb', 'Gm', 'Dm'], melody: 0, tick: 'pulse', cutoff: 190, fifth: 0.2, pad: 0.7 },
  { chords: ['Dm', 'Bb', 'Gm', 'Dm'], melody: 0.55, tick: 'pulse', cutoff: 230, fifth: 0.5, pad: 0.9 },
  { chords: ['Dm', 'F', 'Gm', 'Asus'], melody: 1, tick: 'hammer', cutoff: 280, fifth: 0.8, pad: 1 },
  { chords: ['Dm', 'Bb', 'Gm', 'Dm'], melody: 0.6, tick: 'double', high: true, cutoff: 320, fifth: 1, pad: 1 },
  { chords: ['Bb', 'C', 'Dm', 'Dm'], melody: 0, tick: 'none', cutoff: 210, fifth: 1, pad: 1.15 },
  { chords: ['Dm', 'F', 'Gm', 'Asus'], melody: 1, tick: 'pulse', cutoff: 260, fifth: 0.6, pad: 1 },
  { chords: ['Bb', 'C', 'Dm', 'Dm'], melody: 0.8, tick: 'burst', high: true, cutoff: 330, fifth: 0.9, pad: 1 },
  { chords: ['Gm', 'Dm', 'Bb', 'Dm'], melody: 0.3, tick: 'pulse', cutoff: 200, fifth: 0.3, pad: 0.8 },
];

export const CYCLE_BARS = FORM.length * SECTION_BARS;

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

interface Phrase {
  chord: Chord;
  /** Index into the chord's motifs, or -1 for silence. */
  motif: number;
  shift: number;
}

/** The phrase for each pair of bars in a section. Decided once per section, so both bars of a phrase agree. */
function phrases(sectionNumber: number): Phrase[] {
  const section = FORM[sectionNumber % FORM.length];
  const rand = rng(sectionNumber * 7919 + 17);
  let last = -1;
  return section.chords.map((chord, i) => {
    const pool = MOTIFS[chord];
    const play = rand() < section.melody;
    let motif = Math.floor(rand() * pool.length);
    if (motif === last) motif = (motif + 1) % pool.length;
    const top = Math.max(...pool[motif].map((n) => n[1]));
    // The octave lift only goes where the phrase stays at or under G5.
    const shift = section.high && top <= 3 && rand() < 0.7 ? 7 : 0;
    // A cycle never opens a melodic section on silence: the first phrase always speaks.
    const speaks = play || (section.melody >= 0.5 && i === 0);
    if (speaks) last = motif;
    return { chord, motif: speaks ? motif : -1, shift };
  });
}

/** Every phrase the melody can play, as frequencies in order. For tests that compare melodies. */
export function titlePhrases(): number[][] {
  return Object.values(MOTIFS).flatMap((pool) => pool.map((motif) => motif.map(([, degree]) => degreeFreq(degree))));
}

/** Everything that starts in one bar. Times are seconds from the start of the bar. */
export function composeBar(bar: number): MusicEvent[] {
  const sectionNumber = Math.floor(bar / SECTION_BARS);
  const section = FORM[sectionNumber % FORM.length];
  const inSection = bar % SECTION_BARS;
  const phraseIndex = Math.floor(inSection / 2);
  const firstOfPhrase = inSection % 2 === 0;
  const phrase = phrases(sectionNumber)[phraseIndex];
  const rand = rng(bar * 104729 + 71);
  const events: MusicEvent[] = [];

  events.push({ kind: 'drone', layer: 'musicDrone', at: 0, cutoff: section.cutoff, fifth: section.fifth });

  if (firstOfPhrase) {
    // The chord swells in and is held for both bars.
    for (const s of VOICINGS[phrase.chord]) {
      events.push({ kind: 'pad', layer: 'musicPad', at: 0, freq: semi(s), dur: BAR * 2, gain: section.pad });
    }
  }

  if (phrase.motif >= 0) {
    const offset = firstOfPhrase ? 0 : STEPS_PER_BAR;
    for (const [step, degree, len] of MOTIFS[phrase.chord][phrase.motif]) {
      if (step < offset || step >= offset + STEPS_PER_BAR) continue;
      events.push({
        kind: 'note',
        layer: 'musicMelody',
        at: (step - offset) * STEP,
        freq: degreeFreq(degree + phrase.shift),
        dur: Math.max(1.6, len * STEP * 1.5),
        gain: 0.8 + rand() * 0.2,
      });
    }
  }

  const inWindow = bar % WINDOW_BARS;
  // The very first bars of the piece are drone and pad only.
  const tick = bar < 2 ? 'none' : section.tick;
  for (const [step, loud, high] of TICKS[tick]) {
    // Soft strikes drop out now and then, so no two bars tick quite alike.
    if (loud < 0.75 && rand() < 0.15) continue;
    // The last strikes of a window make room for the refresh.
    if (inWindow === WINDOW_BARS - 1 && step >= 12) continue;
    events.push({
      kind: 'tick',
      layer: 'musicTick',
      at: step * STEP,
      drain: (inWindow * STEPS_PER_BAR + step) / (WINDOW_BARS * STEPS_PER_BAR),
      gain: loud,
      high: high === 1,
    });
  }
  if (tick !== 'none' && inWindow === WINDOW_BARS - 1) {
    events.push({ kind: 'sweep', layer: 'musicTick', at: 12 * STEP, dur: 4 * STEP, gain: 1 });
  }

  return events;
}
