import type { AttackLevel } from '../levels';
import { Simulation } from '../sim';

/**
 * Star ratings for attack contracts, from numbers the sim already produces.
 *
 *   1 star   the lock bit flipped
 *   +1       within par ticks
 *   +1       with a pattern no longer than par
 *
 * Par comes from the level's known solution. Par ticks carry some slack, so
 * patterns that are the same attack in a different order (mirrored, rotated)
 * are not marked down for a tick or two of phase.
 */

export const PAR_SLACK = 0.15;

export interface AttackPar {
  ticks: number;
  length: number;
}

const cache = new Map<string, AttackPar | null>();

/** Par for a level, or null when it has no known solution (it cannot be won). */
export function attackPar(level: AttackLevel): AttackPar | null {
  const hit = cache.get(level.id);
  if (hit !== undefined) return hit;
  let par: AttackPar | null = null;
  if (level.solution) {
    const sim = new Simulation(level.sim, level.defense);
    const { row, col } = level.target;
    const used = sim.runPattern(level.solution, level.tickBudget, (s) => s.isFlipped(row, col));
    if (sim.isFlipped(row, col)) par = { ticks: Math.ceil(used * (1 + PAR_SLACK)), length: level.solution.length };
  }
  cache.set(level.id, par);
  return par;
}

export interface StarBreakdown {
  stars: number;
  inTime: boolean;
  short: boolean;
  par: AttackPar | null;
}

/** Stars for a winning run of `ticks` ticks with a pattern of `patternLength` steps. */
export function attackStars(level: AttackLevel, ticks: number, patternLength: number): StarBreakdown {
  const par = attackPar(level);
  const inTime = !!par && ticks <= par.ticks;
  const short = !!par && patternLength <= par.length;
  return { stars: 1 + (inTime ? 1 : 0) + (short ? 1 : 0), inTime, short, par };
}
