import { ATTACK_LEVELS, DEFEND_LEVELS, type Level } from '../levels';
import type { ProgressLike } from './achievements';

export const SHARE_URL = 'https://rarya02.github.io/hammer-time/';

const STAR = '★';
const EMPTY = '☆';
/** A level that cannot be won, once it has been settled. */
const SETTLED = '✓';
const OPEN = '·';

function symbols(level: Level, progress: ProgressLike): string {
  const p = progress[level.id];
  const winnable = level.kind === 'defend' || !!level.solution;
  if (!winnable) return p?.completed ? SETTLED : OPEN;
  if (!p?.completed) return EMPTY.repeat(3);
  const n = Math.max(0, Math.min(3, p.stars ?? 1));
  return STAR.repeat(n) + EMPTY.repeat(3 - n);
}

/** Stars earned out of the stars there are, counting only levels that can be won. */
export function starTotals(progress: ProgressLike, levels: readonly Level[] = [...ATTACK_LEVELS, ...DEFEND_LEVELS]) {
  const winnable = levels.filter((l) => l.kind === 'defend' || !!l.solution);
  const got = winnable.reduce((n, l) => n + (progress[l.id]?.completed ? Math.min(3, progress[l.id]?.stars ?? 1) : 0), 0);
  return { got, max: winnable.length * 3 };
}

/**
 * A short result to paste anywhere. Stars per level as symbols, in order,
 * and nothing else about the levels: no names, no solutions, no story.
 */
export function shareText(progress: ProgressLike, heading = 'Hammer Time'): string {
  const act1 = ATTACK_LEVELS.map((l) => symbols(l, progress)).join(' ');
  const act2 = DEFEND_LEVELS.map((l) => symbols(l, progress)).join(' ');
  const { got, max } = starTotals(progress);
  return [heading, `Act 1  ${act1}`, `Act 2  ${act2}`, `${got} of ${max} stars`, SHARE_URL].join('\n');
}
