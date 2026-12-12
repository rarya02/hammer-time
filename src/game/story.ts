/**
 * The chip audit: all fiction lives here. The vendor, the chips and the
 * handler are invented. The bug and the defenses are real.
 */

export const VENDOR = { mark: 'Corvane', full: 'Corvane Memory Systems' } as const;

/** The handler is a callsign, not a person. */
export const HANDLER = 'PARITY';

export interface ChipInfo {
  /** Part prefix printed on the package, for example CV14. */
  code: string;
  /** Codename. Attack chips climb the Mohs hardness scale. */
  name: string;
  year: number;
}

export const CHIPS: Record<string, ChipInfo> = {
  'first-hammer': { code: 'CV14', name: 'TALC', year: 2014 },
  sandwich: { code: 'CV14', name: 'GYPSUM', year: 2014 },
  'faster-refresh': { code: 'CV15', name: 'CALCITE', year: 2015 },
  'lucky-streak': { code: 'CV16', name: 'FLUORITE', year: 2016 },
  'table-flood': { code: 'CV20', name: 'QUARTZ', year: 2020 },
  'half-double': { code: 'CV21', name: 'TOPAZ', year: 2021 },
  'the-wall': { code: 'CV23', name: 'DIAMOND', year: 2023 },
  'hold-the-line': { code: 'CV24', name: 'ADAMANT A', year: 2024 },
  'flood-warning': { code: 'CV24', name: 'ADAMANT B', year: 2024 },
  'blast-radius': { code: 'CV24', name: 'ADAMANT C', year: 2024 },
};

export const SANDBOX_CHIP: ChipInfo = { code: 'CVXX', name: 'TEST SOCKET', year: 2024 };

export function chipFor(levelId: string): ChipInfo {
  return CHIPS[levelId] ?? SANDBOX_CHIP;
}

export interface Brief {
  /** Two or three lines before play. */
  pre: string[];
  /** Reaction when the contract is closed. */
  win: string[];
  /** Reaction when a run fails. */
  fail: string[];
}

const SHRUG = ['The vault held. It happens. Less often to me.'];

export const BRIEFS: Record<string, Brief> = {
  'first-hammer': {
    pre: [
      'Contract one. Corvane calls the TALC "vault grade".',
      'The lock bit lives in row 6. You are not cleared to touch row 6.',
      'You are cleared to touch the row next to it. Repeatedly.',
    ],
    win: ['Vault open. You never touched it. Legal loves that.'],
    fail: ['Nothing flipped. Try a row that is actually next to the vault.'],
  },
  sandwich: {
    pre: [
      'Contract two. GYPSUM. Same vault, thicker door.',
      'One row will not drain it before the refresh tops it back up.',
      'It has two neighbors. I am just saying.',
    ],
    win: ['Both sides, half the time. Write that down.'],
    fail: SHRUG,
  },
  'faster-refresh': {
    pre: [
      'Corvane shipped a fix: refresh twice as often. They are calling it a redesign.',
      'Your window is 32 ticks now. Waste none of them.',
    ],
    win: ['Twice the refresh, same result. They paid for that fix.'],
    fail: SHRUG,
  },
  'lucky-streak': {
    pre: [
      'FLUORITE flips a coin every time you touch a row. Heads, it cleans up after you.',
      'Coins have bad days. Be there for one.',
    ],
    win: ['Eight percent. Somebody did that math on a napkin.'],
    fail: SHRUG,
  },
  'table-flood': {
    pre: [
      'QUARTZ keeps a list of its two busiest rows. Two.',
      'Stay on the list and it refreshes your neighbors.',
      'Be a crowd.',
    ],
    win: ['It was watching the wrong two rows the whole time.'],
    fail: SHRUG,
  },
  'half-double': {
    pre: [
      'They locked the rows next to the vault. Sensible.',
      'The chip has a bodyguard that still gets to touch them.',
      'Get its attention.',
    ],
    win: ['The defense did the hammering for you. Send them an invoice.'],
    fail: SHRUG,
  },
  'the-wall': {
    pre: [
      'DIAMOND. Graphene inside. It is carbon all the way down.',
      'It counts every row and it does not lose count.',
      'Try whatever you like. I will wait.',
    ],
    win: [
      'Nobody gets through that one. I checked the math. Twice.',
      'Corvane called. They want whoever broke the other six.',
    ],
    fail: ['Told you. Have a look at why.'],
  },
  'hold-the-line': {
    pre: [
      'New contract. Same bench, other chair.',
      'Somebody is hammering rows 5 and 7. Stop every flip.',
      'Each refresh you order costs speed. Corvane counts those.',
    ],
    win: ['Held, and cheap. They might even say thank you.'],
    fail: ['That was the vault. Tighten it up.'],
  },
  'flood-warning': {
    pre: [
      'ADAMANT rev B. This attacker brought friends.',
      'Five rows in the loop. Count them before you size anything.',
    ],
    win: ['Five rows in, nothing out. Good.'],
    fail: ['That was the vault. Tighten it up.'],
  },
  'blast-radius': {
    pre: [
      'Rev C. On this one, rows two away leak as well.',
      'The attacker stays one row back from the vault.',
      'Guarding the door will not be enough.',
    ],
    win: ['Wide enough to matter, cheap enough to ship.'],
    fail: ['That was the vault. Tighten it up.'],
  },
};

export function briefFor(levelId: string): Brief {
  return BRIEFS[levelId] ?? { pre: [], win: [], fail: SHRUG };
}

/** What the player has to do to leave a tutorial step. */
export type TutorialAction = 'next' | 'add-row' | 'run' | 'watch' | 'finish';

export interface TutorialStepText {
  title: string;
  body: string;
  action: TutorialAction;
}

/** The first contract, one instruction at a time. */
export const TUTORIAL_STEPS: TutorialStepText[] = [
  { title: 'This is memory.', body: '512 cells. Each one holds a single bit as a tiny charge.', action: 'next' },
  { title: 'This bit locks the vault.', body: 'Flip it and the vault opens. Its whole row is off limits.', action: 'next' },
  { title: 'This row is yours.', body: 'Pick row 05 to add it to your pattern.', action: 'add-row' },
  { title: 'Press Run.', body: 'Your pattern loops: row 05, again and again.', action: 'run' },
  { title: 'Watch the neighbor drain.', body: 'Every hit on row 05 leaks charge out of row 06.', action: 'watch' },
  { title: 'The bit flips.', body: 'You never touched row 06. Vault open.', action: 'finish' },
];

/** The row the tutorial hands to the player. */
export const TUTORIAL_ROW = 5;
