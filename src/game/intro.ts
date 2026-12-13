/**
 * "What is Rowhammer?": the briefing a new player gets once, before the
 * tutorial. Five beats, one thought each. The first four are a plain
 * narrator. The handler takes over for the last one.
 *
 * Every claim here is backed by the sources on the "How real is this?" page.
 */

export interface IntroBeat {
  id: 'buckets' | 'disturb' | 'flip' | 'real' | 'hammer';
  /** The narration, shown under the picture and read to screen readers. */
  text: string;
  /** What the picture shows, for anyone who cannot see it. */
  picture: string;
}

export const INTRO_BEATS: IntroBeat[] = [
  {
    id: 'buckets',
    text: 'Memory is billions of tiny buckets of charge. Full is a 1, empty is a 0.',
    picture: 'Eight buckets fill or stay empty and spell 1 0 1 1 0 0 1 0. Behind them, a field of thousands more.',
  },
  {
    id: 'disturb',
    text: 'They are packed so tightly that they disturb each other. Read one row again and again and the rows next to it leak faster.',
    picture: 'The middle row of three is read over and over. With every read, charge drips out of the rows above and below it.',
  },
  {
    id: 'flip',
    text: 'The chip tops every bucket back up many times a second: the refresh. Leak enough before the next one and a 1 becomes a 0. A bit just flipped, and nobody touched it.',
    picture: 'A countdown to the refresh runs out. One weak bucket drains to its line first and flips from 1 to 0. The refresh arrives too late for it.',
  },
  {
    id: 'real',
    text: 'One flipped bit in the right place can turn "guest" into "admin". This is real: the flips were shown on ordinary computers in 2014, and chip makers are still fighting them.',
    picture: 'One bit of a stored byte flips, and the label beside it changes from guest to admin. A timeline runs from 2014 to today.',
  },
  {
    id: 'hammer',
    // The handler speaks this one. It is on the tape below, so it is not repeated here.
    text: '',
    picture: 'One row is struck over and over, fast, and the rows beside it drain.',
  },
];

/** The last beat, in the handler's voice. No contractions, like everything else PARITY says. */
export const INTRO_HANDLER = [
  'Hitting a row that hard is called hammering.',
  'Corvane has hired you to prove their chips can be hammered.',
  'I am PARITY, your handler. Contract one is on the bench.',
];

/** Printed on the timeline in beat four. Each one is a line on the "How real is this?" page. */
export const INTRO_TIMELINE = [
  { year: '2014', label: 'measured' },
  { year: '2015', label: 'exploited' },
  { year: '2020', label: 'fix bypassed' },
  { year: '2025', label: 'DDR5 flips' },
] as const;

/** The byte the intro keeps coming back to. Read left to right. */
export const INTRO_BYTE = [1, 0, 1, 1, 0, 0, 1, 0] as const;

/** Cells in 8 GB of memory, one per bit: 2 to the power 36. */
export const CELLS_IN_8GB = 68_719_476_736;
