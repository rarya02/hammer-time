/**
 * All fiction lives here. The vendor, the lab, the chips and the handler are
 * invented. The bug and the defenses are real.
 *
 * The setup: Corvane makes memory chips and says they cannot be hammered.
 * The player works at an independent test lab whose customers pay to find
 * out whether that is true (Act 1). Corvane only becomes the customer after
 * The Wall, when it hires the lab to defend its next chip (Act 2).
 */

export const VENDOR = { mark: 'Corvane', full: 'Corvane Memory Systems' } as const;

/** The player's employer. Invented, like the vendor. */
export const LAB = { mark: 'Streak Plate', full: 'Streak Plate Labs' } as const;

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

export const BRIEFS: Record<string, Brief> = {
  'first-hammer': {
    pre: [
      'Contract one. Corvane calls the TALC "vault grade".',
      'The lock bit is in row 6. You are not cleared to open row 6.',
      'You are cleared to open the row next to it. Repeatedly.',
    ],
    win: ['Flipped. You never opened its row. Legal loves that.'],
    fail: ['Nothing flipped. The lock bit is in row 6. You were not close.'],
  },
  sandwich: {
    pre: [
      'Contract two. GYPSUM. Still "vault grade". Thicker door.',
      'Hammer one row and the refresh gets there first.',
      'It has two neighbors. I am just saying.',
    ],
    win: ['Both sides, half the time. Write that down.'],
    fail: ['Close. Then the refresh wiped your work. It will do that every time.'],
  },
  'faster-refresh': {
    pre: [
      'Corvane shipped a fix: refresh twice as often. They are calling it a redesign.',
      'Your window is 32 ticks now. Waste none of them.',
    ],
    win: ['Twice the refresh, same result. They paid for that fix.'],
    fail: ['The refresh got there first. It is twice as fast now. Keep up.'],
  },
  'lucky-streak': {
    pre: [
      'FLUORITE flips a coin every time you open a row. Heads, it cleans up after you.',
      'Coins have bad days. Be there for one.',
    ],
    win: ['Eight percent. Somebody did that math on a napkin.'],
    fail: ['The coin won that round. It does not have to win the next.'],
  },
  'table-flood': {
    pre: [
      'QUARTZ keeps a list of its two busiest rows. Two.',
      'Stay on the list and it refreshes your neighbors.',
      'Be a crowd.',
    ],
    win: ['It was watching the wrong two rows the whole time.'],
    fail: ['It counted you. Both of you.'],
  },
  'half-double': {
    pre: [
      'They locked the rows next to the lock bit. Sensible.',
      'The chip has a bodyguard that still gets to open them.',
      'Get its attention.',
    ],
    win: ['The defense did the hammering for you. The customer still gets the invoice.'],
    fail: ['Wrong rows, or the right rows with too much company.'],
  },
  'the-wall': {
    pre: [
      'DIAMOND. Graphene inside. It is carbon all the way down.',
      'It counts every row and it does not lose count.',
      'Try whatever you like. I will wait.',
    ],
    win: [
      'Nobody gets through that one. I checked the math. Twice.',
      'Corvane called. They want to hire whoever broke the other six.',
    ],
    fail: ['Told you. Have a look at why.'],
  },
  'hold-the-line': {
    pre: [
      'New customer: Corvane. Same bench, other chair.',
      'Somebody is hammering rows 5 and 7. Stop every flip.',
      'Each refresh you order costs speed. Corvane counts those.',
    ],
    win: ['Held, and cheap. They might even say thank you.'],
    fail: ['That flip was the lock bit. Corvane noticed.'],
  },
  'flood-warning': {
    pre: [
      'ADAMANT rev B. This attacker brought friends.',
      'Five rows in the loop. Count them before you size anything.',
    ],
    win: ['Five rows in, nothing out. Good.'],
    fail: ['Flooded. It brought five rows. You planned for fewer.'],
  },
  'blast-radius': {
    pre: [
      'Rev C. On this one, rows two away leak as well.',
      'The attacker stays one row back from the lock bit.',
      'Guarding its neighbors will not be enough.',
    ],
    win: ['Wide enough to matter, cheap enough to ship.'],
    fail: ['You guarded the wrong rows.'],
  },
};

export function briefFor(levelId: string): Brief {
  return BRIEFS[levelId] ?? { pre: [], win: [], fail: [] };
}

/** What the handler says on the title screen. */
export const TITLE_LINES = {
  fresh: 'You are late. The chip is already on the bench.',
  back: 'Back again. The bench is how you left it.',
};

/** What the handler says over the campaign map, given the next open chip. */
export function mapLine(next: { kind: 'attack' | 'defend'; name: string } | null): string {
  if (!next) return 'Every chip on this bench has been through your hands. Go and break the sandbox.';
  if (next.kind === 'defend') return `Other chair now. ${next.name} needs a defense.`;
  return `${next.name} is next. ${VENDOR.mark} is confident. They usually are.`;
}

/** PARITY's closing message at the end of each act. */
export const ACT_END: Record<1 | 2, string[]> = {
  1: [
    'Six chips broken, one that held. That is a better record than Corvane deserves.',
    'They read your report. Then they read it again.',
    'Now Corvane is the customer. They want the next chip to hold. Same bench. Other chair.',
  ],
  2: [
    'Three contracts, and the lock bit held every time.',
    'Corvane is calling it ADAMANT. I am calling it done.',
    'The bench is yours. Break whatever you like. Nobody is paying for it now.',
  ],
};

/** After "Show me" loads a working answer. */
export const SHOW_ME_LINE = 'Loaded one that works. Press Run and watch what it does.';

/** The sandbox has no contract. The handler says so once. */
export const SANDBOX_BRIEF = ['Test socket. Nothing here counts.', 'Change anything. Break whatever you like.'];

/**
 * The first of three hints: a nudge that points without telling. The second
 * is the level's own hint, and the third loads a working answer.
 */
export const NUDGES: Record<string, string> = {
  'first-hammer': 'The lock bit is in row 6. Look at what is right next to row 6.',
  sandwich: 'One neighbor is not enough before the refresh. Row 6 has two.',
  'faster-refresh': 'You have 32 ticks a window. Opening a row that is not next to row 6 wastes one.',
  'lucky-streak': 'You cannot stop the coin. Use the tightest pattern you know and let it run.',
  'table-flood': 'Watch the table. Your two rows sit in it until they reach 8.',
  'half-double': 'You cannot open row 5 or row 7. Something else on this chip can.',
  'the-wall': 'Try your best trick from each earlier contract and watch the counters.',
  'hold-the-line': 'Start with something that watches rows. Then make it cheaper.',
  'flood-warning': "Count the rows in the attacker's loop. Compare that with your table.",
  'blast-radius': 'Look at which row is flipping, and which rows your defense refreshes.',
};

/** What the player has to do to leave a tutorial step. */
export type TutorialAction = 'next' | 'add-row' | 'run' | 'watch' | 'finish';

export interface TutorialStepText {
  title: string;
  body: string;
  action: TutorialAction;
}

/**
 * The first contract, one instruction at a time. It teaches the controls.
 * The intro has already said what the bug is, so nothing here explains it
 * again, but every step still names what it points at, for a player who
 * skipped the intro.
 */
export const TUTORIAL_STEPS: TutorialStepText[] = [
  { title: 'This is the chip.', body: 'Every square is a cell. A full cell is a 1.', action: 'next' },
  { title: 'This is the lock bit.', body: 'Flip it to close the contract. You may not open its row, row 06.', action: 'next' },
  { title: 'Pick the row next to it.', body: 'Select row 05 to add it to your pattern.', action: 'add-row' },
  { title: 'Press Run.', body: 'The bench opens your pattern in a loop: row 05, again and again.', action: 'run' },
  { title: 'Watch the lock bit leak.', body: 'Each time row 05 is opened, row 06 leaks a little.', action: 'watch' },
  { title: 'The lock bit flipped.', body: 'You never opened row 06. Contract closed.', action: 'finish' },
];

/** The row the tutorial hands to the player. */
export const TUTORIAL_ROW = 5;
