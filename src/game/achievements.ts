import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { MECHANICS } from './mechanics';

/** Saved state the commendations are judged on. Matches the shape of the app's saved progress. */
export type ProgressLike = Record<string, { completed?: boolean; stars?: number; conceded?: boolean; tried?: string[] } | undefined>;

export interface Achievement {
  id: string;
  /** The name on the card, in PARITY's voice. */
  title: string;
  /** What it takes, in plain words. Shown before it is earned. */
  requirement: string;
  /** PARITY's note once it is earned. */
  note: string;
}

/** Patterns The Wall has to see before conceding counts as stubborn. */
export const WALL_PATTERNS = 5;
/** Flips in one run for Collateral. */
export const COLLATERAL_FLIPS = 10;

export const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'collateral',
    title: 'Collateral',
    requirement: `Flip ${COLLATERAL_FLIPS} bits in one run. The test socket does not stop at one.`,
    note: 'Ten bits. Corvane will want an explanation. I will not be giving one.',
  },
  {
    id: 'crowd',
    title: 'Be a crowd',
    requirement: 'Win Table Flood with exactly three rows.',
    note: 'Three rows, two counters. Somebody had to be left out.',
  },
  {
    id: 'unassisted',
    title: 'Unassisted',
    requirement: 'Close a contract without asking for a hint.',
    note: 'You did not ask me anything. I am fine with that.',
  },
  {
    id: 'stubborn',
    title: 'Stubborn',
    requirement: `Concede The Wall after trying at least ${WALL_PATTERNS} different patterns.`,
    note: 'Five patterns against a proof. Thorough. Wrong, but thorough.',
  },
  {
    id: 'other-chair',
    title: 'Other chair',
    requirement: 'Settle The Wall.',
    note: 'Corvane wants you on their side now. Try not to enjoy it.',
  },
  {
    id: 'clean-break',
    title: 'Clean break',
    requirement: 'Three stars on every contract in Act 1 that can be won.',
    note: 'Six chips, eighteen stars. Corvane has stopped returning my calls.',
  },
  {
    id: 'tight-ship',
    title: 'Tight ship',
    requirement: 'Three stars on every contract in Act 2.',
    note: 'Nothing flips and nobody pays for it. That is the whole job.',
  },
  {
    id: 'paper-trail',
    title: 'Paper trail',
    requirement: 'File every section of the Field Manual.',
    note: 'You read the manual. Nobody reads the manual.',
  },
];

/** The smallest rotation of a pattern: the same loop started at a different step counts once. */
export function canonicalPattern(pattern: readonly number[]): string {
  let best = '';
  for (let i = 0; i < pattern.length; i++) {
    const key = [...pattern.slice(i), ...pattern.slice(0, i)].map((r) => String(r).padStart(2, '0')).join(',');
    if (best === '' || key < best) best = key;
  }
  return best;
}

/** Commendations that follow from saved state alone. Event based ones are awarded where they happen. */
export function earnedFromState(progress: ProgressLike, seen: readonly string[]): string[] {
  const out: string[] = [];
  const wall = progress['the-wall'];
  if (wall?.completed) out.push('other-chair');
  if (wall?.conceded && (wall.tried?.length ?? 0) >= WALL_PATTERNS) out.push('stubborn');
  if (ATTACK_LEVELS.filter((l) => l.solution).every((l) => (progress[l.id]?.stars ?? 0) >= 3)) out.push('clean-break');
  if (DEFEND_LEVELS.every((l) => (progress[l.id]?.stars ?? 0) >= 3)) out.push('tight-ship');
  if (MECHANICS.every((m) => seen.includes(m.id))) out.push('paper-trail');
  return out;
}

/** Commendations earned by closing a level. */
export function earnedByWin(win: { levelId: string; pattern?: readonly number[]; hintsUsed: boolean; guided: boolean }): string[] {
  const out: string[] = [];
  if (win.levelId === 'table-flood' && win.pattern && new Set(win.pattern).size === 3) out.push('crowd');
  // The tutorial tells you every move, so it does not count as unassisted.
  if (!win.hintsUsed && !win.guided) out.push('unassisted');
  return out;
}

export function achievementById(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
