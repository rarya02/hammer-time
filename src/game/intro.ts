import { HANDLER, LAB, VENDOR } from './story';

/**
 * The intro a new player gets once, before the tutorial, in two short
 * chapters. Chapter 1 says what the bug is, for someone who has never heard
 * of any of it. Chapter 2 says who the player is and what the job is.
 *
 * One idea per beat, and one word per idea, the same words the rest of the
 * game uses: a row is opened, a cell leaks, the chip refreshes, a bit flips.
 *
 * Every claim in chapter 1 is backed by the sources on the "How real is
 * this?" page.
 */

export type ChapterId = 'bug' | 'job';

export type BeatId =
  | 'cells'
  | 'rows'
  | 'leak'
  | 'refresh'
  | 'flaw'
  | 'hammer'
  | 'matters'
  | 'vendor'
  | 'lab'
  | 'contract'
  | 'handler';

export interface IntroBeat {
  id: BeatId;
  /** The narration, shown under the picture and read to screen readers. */
  text: string;
  /** What the picture shows, for anyone who cannot see it. */
  picture: string;
  /** The player does this one: each press opens the row, against the refresh. */
  interactive?: boolean;
}

export interface IntroChapter {
  id: ChapterId;
  number: 1 | 2;
  /** On the title card. */
  title: string;
  /** One line under the title. */
  lead: string;
  /** What the replay is called on the title screen and in the Field Manual. */
  menu: string;
  beats: IntroBeat[];
}

export const INTRO_CHAPTERS: IntroChapter[] = [
  {
    id: 'bug',
    number: 1,
    title: 'The bug',
    lead: 'What goes wrong inside a memory chip.',
    menu: 'What is Rowhammer?',
    beats: [
      {
        id: 'cells',
        text: 'Memory is a grid of tiny cells. Each one holds a little charge: full is a 1, empty is a 0.',
        picture: 'A grid of cells fills up. Some are full and some stay empty. A full one is marked 1 and an empty one is marked 0.',
      },
      {
        id: 'rows',
        text: 'The cells sit in rows, and the chip cannot read one cell alone. To read anything, it has to open the whole row.',
        picture: 'One cell is wanted. Its whole row lights up from end to end, the cell is read, and the row goes dark again.',
      },
      {
        id: 'leak',
        text: 'Every cell leaks. Left alone, its charge slowly runs out, like a bucket with a small hole.',
        picture: 'Nothing touches the grid. The charge in every full cell slowly sags, and drops of it fall away.',
      },
      {
        id: 'refresh',
        text: 'So the chip goes round many times a second and fills every row back up: the refresh. It is normal, and it never stops.',
        picture: 'A green sweep runs down the grid and fills every cell back to the top. The cells sag a little, and the sweep comes round again, and again.',
      },
      {
        id: 'flaw',
        text: 'The flaw: the cells are packed so tightly that opening a row shakes the rows next to it, and they leak a little faster. Once is harmless.',
        picture: 'One row is opened, once. The rows above and below it jolt and lose a little charge. The next refresh fills them back up.',
      },
      {
        id: 'hammer',
        text: 'Open the same row again and again, fast, and a cell next to it leaks too far before the refresh can save it. That is hammering: a 1 becomes a 0, and nobody touched that cell.',
        picture:
          'Your turn. Every press opens the middle row, and the rows next to it leak. One cell in brackets has a red line. Get its charge down to that line before the countdown to the next refresh runs out.',
        interactive: true,
      },
      {
        id: 'matters',
        text: 'One flipped bit in the right place can turn "guest" into "admin". The flips were shown on ordinary computers in 2014, and chip makers are still fighting them.',
        picture: 'The flipped cell is one bit of a stored word. With that bit changed, the word reads admin where it read guest. A timeline runs from 2014 to today.',
      },
    ],
  },
  {
    id: 'job',
    number: 2,
    title: 'The job',
    lead: 'Who you work for, and what they pay you to break.',
    menu: 'The story so far',
    beats: [
      {
        id: 'vendor',
        text: `${VENDOR.full} makes memory chips. ${VENDOR.mark} says its chips cannot be hammered.`,
        picture: `A ${VENDOR.mark} chip in its package, lid on. A sticker is slapped on it: "vault grade", cannot be hammered.`,
      },
      {
        id: 'lab',
        text: `You work at ${LAB.full}, an independent test lab. Customers send in ${VENDOR.mark} chips and pay the lab to find out whether that is true.`,
        picture: `The chip lands on a bench at ${LAB.full}, next to a work order from a customer. The order asks one question: can it be hammered?`,
      },
      {
        id: 'contract',
        text: 'Each job is a contract: one chip on your bench, and one protected bit on it, the lock bit, in a row you are not allowed to open. Flip it anyway and the contract is closed.',
        picture:
          'The lid comes off the chip. One cell in brackets is the lock bit, and its row is marked off limits. The row next to it is hammered, the lock bit leaks down to its red line and flips, and the work order is stamped: contract closed.',
      },
      {
        id: 'handler',
        // The handler speaks this one. It is on the tape below, so it is not repeated here.
        text: '',
        picture: 'The first chip sits in the socket on your bench with its lid off and its lock bit in brackets.',
      },
    ],
  },
];

export const INTRO_BEATS: IntroBeat[] = INTRO_CHAPTERS.flatMap((c) => c.beats);

/** Which chapters a visit plays: both for a first viewing, one for a replay. */
export type IntroPart = 'all' | ChapterId;

export function chaptersFor(part: IntroPart): IntroChapter[] {
  return part === 'all' ? INTRO_CHAPTERS : INTRO_CHAPTERS.filter((c) => c.id === part);
}

/** The last beat, in the handler's voice. No contractions, like everything else PARITY says. */
export const INTRO_HANDLER = [`I am ${HANDLER}, your handler at ${LAB.mark}.`, 'I pick the contracts, and I talk you through them.'];

/** How the handler signs off: into the first contract, or back to wherever the player was. */
export const INTRO_SIGN_OFF = {
  first: `Contract one is on the bench. A ${VENDOR.mark} TALC.`,
  replay: 'The bench is how you left it.',
  afterTheWall: `Since then: six ${VENDOR.mark} chips broken, and one that held. Now ${VENDOR.mark} is the customer.`,
};

export function handlerLines(handsOver: boolean, actOneClosed: boolean): string[] {
  return [...INTRO_HANDLER, handsOver ? INTRO_SIGN_OFF.first : actOneClosed ? INTRO_SIGN_OFF.afterTheWall : INTRO_SIGN_OFF.replay];
}

/** Printed on the timeline in "why it matters". Each one is a line on the "How real is this?" page. */
export const INTRO_TIMELINE = [
  { year: '2014', label: 'measured' },
  { year: '2015', label: 'exploited' },
  { year: '2020', label: 'fix bypassed' },
  { year: '2025', label: 'DDR5 flips' },
] as const;

/** The stored word that the flipped bit belongs to. Read left to right. */
export const INTRO_BYTE = [1, 0, 1, 1, 0, 0, 1, 0] as const;

/** Which bit of that word flips. It has to be a 1, so that "a 1 becomes a 0" is what is shown. */
export const INTRO_FLIP_BIT = 2;

// ------------------------------------------------------------ the race

/**
 * The beat the player does: open one row, again and again, and get the cell
 * next to it down to its flip line before the next refresh fills it back up.
 *
 * It starts brisk, so that a relaxed pace loses to the refresh once and the
 * race is felt. Every refresh that wipes out some hammering makes the next
 * window easier, so nobody is stuck here: the fourth try needs one press a
 * second.
 */
export const RACE = {
  /** Seconds between two refreshes. */
  window: 4,
  /** Presses needed inside one window, at first. */
  need: 14,
  /** Fewer presses are needed after each refresh that beat the player. */
  ease: 3,
  /** Never fewer than this. */
  minNeed: 4,
} as const;

export class HammerRace {
  /** How far the marked cell has leaked toward its flip line: 0 full, 1 at the line. */
  leaked = 0;
  /** Presses needed in this window. */
  need: number = RACE.need;
  /** When the cell flipped, in seconds, or null while it holds. */
  flippedAt: number | null = null;
  /** When each press landed. */
  opens: number[] = [];
  /** Presses since the last refresh. */
  opensThisWindow = 0;
  /** When the current window began: the time of the last refresh. */
  windowStart: number;
  /** Refreshes so far. */
  refreshes = 0;
  /** Refreshes that wiped out some hammering. */
  beaten = 0;
  /** When the refresh last beat the player, or null. */
  beatenAt: number | null = null;
  /** What the last refresh wiped out, for drawing the refill. */
  before = { leaked: 0, opens: 0 };

  constructor(start: number) {
    this.windowStart = start;
  }

  /** Let time pass up to `now`. Returns how many refreshes went by. */
  advance(now: number): number {
    let passed = 0;
    while (now >= this.windowStart + RACE.window) {
      this.windowStart += RACE.window;
      this.refreshes++;
      passed++;
      this.before = { leaked: this.flippedAt === null ? this.leaked : 0, opens: this.opensThisWindow };
      if (this.flippedAt === null) {
        if (this.opensThisWindow > 0) {
          this.beaten++;
          this.beatenAt = this.windowStart;
          this.need = Math.max(RACE.minNeed, this.need - RACE.ease);
        }
        this.leaked = 0;
      }
      this.opensThisWindow = 0;
    }
    return passed;
  }

  /** One press: the row is opened once. */
  open(now: number): 'opened' | 'flipped' | 'over' {
    this.advance(now);
    if (this.flippedAt !== null) return 'over';
    this.opens.push(now);
    this.opensThisWindow++;
    this.leaked = Math.min(1, this.leaked + 1 / this.need);
    if (this.leaked >= 1 - 1e-9) {
      this.leaked = 1;
      this.flippedAt = now;
      return 'flipped';
    }
    return 'opened';
  }

  /** Seconds until the next refresh. */
  untilRefresh(now: number): number {
    return Math.max(0, this.windowStart + RACE.window - now);
  }
}
