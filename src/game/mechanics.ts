import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';

/**
 * Everything the game teaches, one entry each. An entry is announced once
 * with a single sentence the first time it appears on the bench, and from
 * then on it is a section of the Field Manual.
 */
export interface Mechanic {
  id: string;
  title: string;
  /** The one sentence callout. */
  line: string;
  /** A second paragraph for the manual: what it is in the real world. */
  more: string;
  /** The level where it first appears on the bench. */
  at: string;
  /** Learned by closing that level rather than by opening it. */
  onWin?: boolean;
  /** False when the tutorial already teaches it, so no callout is needed. */
  callout?: boolean;
}

export const MECHANICS: Mechanic[] = [
  {
    id: 'hammering',
    title: 'Hammering',
    line: 'Activating a row leaks a little charge out of the rows right next to it.',
    more: 'Do it often enough between two refreshes and a weak cell next door loses its bit. Kim and others measured this on real DRAM in 2014.',
    at: 'first-hammer',
    callout: false,
  },
  {
    id: 'lock-bit',
    title: 'The lock bit',
    line: 'Every contract names one weak bit, and flipping it opens the vault.',
    more: 'Its well is pale, it sits in brackets, and the red line in it is the level at which it gives way. Its row is never yours to touch.',
    at: 'first-hammer',
    callout: false,
  },
  {
    id: 'pattern',
    title: 'The pattern',
    line: 'Your pattern is a short list of rows, struck one per tick, over and over.',
    more: 'Real attacks are the same loop of memory reads, run millions of times. Here a few dozen strikes are enough.',
    at: 'first-hammer',
    callout: false,
  },
  {
    id: 'refresh',
    title: 'Refresh',
    line: 'Every 64 ticks the chip tops every cell back up, and whatever you drained is gone.',
    more: 'Real DRAM does this about every 64 milliseconds. An attack has to finish inside one window.',
    at: 'sandwich',
  },
  {
    id: 'double-sided',
    title: 'Double-sided hammering',
    line: 'Strike both neighbors in turn and the row between them drains three times as fast.',
    more: 'This is the pattern real exploits use, because it flips bits with far fewer strikes.',
    at: 'sandwich',
    onWin: true,
  },
  {
    id: 'refresh-rate',
    title: 'Faster refresh',
    line: 'This chip refreshes twice per window, so a drain has 32 ticks to finish, not 64.',
    more: 'Doubling the refresh rate was the first fix vendors shipped in 2015. It costs every program speed, all the time.',
    at: 'faster-refresh',
  },
  {
    id: 'para',
    title: 'PARA',
    line: 'On every strike the chip flips a weighted coin, and on heads it refreshes both neighbors of the row you hit.',
    more: 'It keeps no state and decoys do not fool it. With a low probability, though, a long enough run of tails gets through.',
    at: 'lucky-streak',
  },
  {
    id: 'trr',
    title: 'TRR',
    line: 'TRR counts its busiest rows in a small table, and a row that reaches the threshold gets its neighbors refreshed.',
    more: 'Target Row Refresh shipped in DDR4. When the table is full, a new row pushes out the lowest count.',
    at: 'table-flood',
  },
  {
    id: 'many-sided',
    title: 'Many-sided hammering',
    line: 'Cycle through more rows than the table holds and every count is thrown out before it matters.',
    more: 'TRRespass used patterns like this in 2020 to beat TRR in shipping memory.',
    at: 'table-flood',
    onWin: true,
  },
  {
    id: 'half-double',
    title: 'Two rows away',
    line: 'On this chip a strike also leaks a little into rows two away, and a refresh counts as a strike on the rows beside it.',
    more: 'Half-Double, disclosed in 2021, turned that around: make the defense refresh the middle rows, and its refreshes do the hammering.',
    at: 'half-double',
  },
  {
    id: 'graphene',
    title: 'Graphene',
    line: 'Graphene sizes its counters so that no row can reach the threshold uncounted, and it refreshes two rows out.',
    more: 'It uses the Misra-Gries algorithm, published for this purpose in 2020. Sized correctly, no pattern floods it.',
    at: 'the-wall',
  },
  {
    id: 'overhead',
    title: 'Overhead and par',
    line: 'Overhead is the refreshes you order per strike, and holding every bit at or under par earns three stars.',
    more: 'Every refresh is time the memory is not serving the machine. A defense nobody can afford to switch on protects nothing.',
    at: 'hold-the-line',
  },
  {
    id: 'sizing',
    title: 'Sizing a defense',
    line: 'A defense has to stop every attacker of this kind, not only the pattern on the bench.',
    more: 'One that holds here but is too small for the class of attack is capped at two stars.',
    at: 'flood-warning',
  },
  {
    id: 'radius',
    title: 'Radius',
    line: 'Radius is how far out a defense refreshes: one covers the neighbors, two covers the rows beyond them.',
    more: 'When rows two away leak, refreshing only the neighbors misses the victim and strikes it besides.',
    at: 'blast-radius',
  },
];

const ORDER = [...ATTACK_LEVELS, ...DEFEND_LEVELS].map((l) => l.id);

/** The one sentence announcements due when a level is opened, minus those already seen. */
export function calloutsFor(levelId: string, seen: readonly string[]): Mechanic[] {
  return MECHANICS.filter((m) => m.at === levelId && !m.onWin && m.callout !== false && !seen.includes(m.id));
}

/**
 * Ids that become known by opening a level: what it introduces, and
 * everything from the levels before it. Someone who arrives by a direct link
 * still gets a manual that covers the ground they skipped.
 */
export function learnedByOpening(levelId: string): string[] {
  const here = ORDER.indexOf(levelId);
  return MECHANICS.filter((m) => {
    const at = ORDER.indexOf(m.at);
    return at < here || (at === here && !m.onWin);
  }).map((m) => m.id);
}

/** Ids that become known by closing a level. */
export function learnedByWinning(levelId: string): string[] {
  return MECHANICS.filter((m) => m.at === levelId && m.onWin).map((m) => m.id);
}

/** Where in the campaign a mechanic turns up, for the manual's locked entries. */
export function mechanicSource(m: Mechanic): { number: number; act: 1 | 2 } {
  const i = ORDER.indexOf(m.at);
  return i < ATTACK_LEVELS.length ? { number: i + 1, act: 1 } : { number: i - ATTACK_LEVELS.length + 1, act: 2 };
}
