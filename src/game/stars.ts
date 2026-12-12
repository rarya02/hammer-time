import type { AttackLevel } from '../levels';
import { Simulation, resolveConfig } from '../sim';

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
 *
 * Against PARA the tick count is decided by coin flips, not by the player,
 * so the second star is not about ticks there. It asks instead whether the
 * pattern was good or just lucky: it must flip the bit on every one of a
 * fixed set of coin sequences. That depends only on the pattern.
 */

export const PAR_SLACK = 0.15;
/** Coin sequences a pattern is tried on when the defense is random. */
export const RELIABILITY_SEEDS = 20;

export interface AttackPar {
  ticks: number;
  length: number;
}

const cache = new Map<string, AttackPar | null>();

function ticksToFlip(level: AttackLevel, pattern: readonly number[], seed?: number): number | null {
  if (pattern.length === 0) return null;
  const sim = new Simulation(seed === undefined ? level.sim : { ...level.sim, seed }, level.defense);
  const { row, col } = level.target;
  const used = sim.runPattern(pattern, level.tickBudget, (s) => s.isFlipped(row, col));
  return sim.isFlipped(row, col) ? used : null;
}

/** Par for a level, or null when it has no known solution (it cannot be won). */
export function attackPar(level: AttackLevel): AttackPar | null {
  const hit = cache.get(level.id);
  if (hit !== undefined) return hit;
  let par: AttackPar | null = null;
  if (level.solution) {
    const used = ticksToFlip(level, level.solution);
    if (used !== null) par = { ticks: Math.ceil(used * (1 + PAR_SLACK)), length: level.solution.length };
  }
  cache.set(level.id, par);
  return par;
}

/** True when chance, not the player, decides how long a win takes on this level. */
export function luckDecidesTicks(level: AttackLevel): boolean {
  return level.defense.id === 'para';
}

/** On how many of the fixed coin sequences the pattern flips the lock bit within budget. */
export function reliability(level: AttackLevel, pattern: readonly number[]): { wins: number; of: number } {
  const base = resolveConfig(level.sim).seed;
  let wins = 0;
  for (let i = 0; i < RELIABILITY_SEEDS; i++) if (ticksToFlip(level, pattern, base + i) !== null) wins++;
  return { wins, of: RELIABILITY_SEEDS };
}

export interface Criterion {
  got: boolean;
  label: string;
}

export interface StarBreakdown {
  stars: number;
  /** Always three, in star order. */
  criteria: [Criterion, Criterion, Criterion];
  par: AttackPar | null;
}

/** Stars for a winning run of `ticks` ticks with the given pattern. */
export function attackStars(level: AttackLevel, ticks: number, pattern: readonly number[]): StarBreakdown {
  const par = attackPar(level);
  let second: Criterion;
  if (luckDecidesTicks(level)) {
    const r = reliability(level, pattern);
    second = { got: r.wins === r.of, label: `Not luck: flips on ${r.wins} of ${r.of} coin sequences` };
  } else {
    second = { got: !!par && ticks <= par.ticks, label: par ? `In ${par.ticks} ticks or fewer` : 'In par ticks' };
  }
  const third: Criterion = {
    got: !!par && pattern.length <= par.length,
    label: par ? (par.length === 1 ? 'Pattern of 1 row' : `Pattern of ${par.length} rows or fewer`) : 'Short pattern',
  };
  const criteria: [Criterion, Criterion, Criterion] = [{ got: true, label: 'Lock bit flipped' }, second, third];
  return { stars: criteria.filter((c) => c.got).length, criteria, par };
}

/**
 * The same attack written other ways: every rotation of the loop, the loop
 * run backwards, and the loop mirrored across the lock bit's row when the
 * level allows those rows. A fair rating gives all of them the same stars.
 */
export function equivalentPatterns(level: AttackLevel, pattern: readonly number[]): number[][] {
  const seen = new Map<string, number[]>();
  const add = (p: number[]) => {
    for (let i = 0; i < p.length; i++) {
      const r = [...p.slice(i), ...p.slice(0, i)];
      seen.set(r.join(','), r);
    }
  };
  const allowed = (p: number[]) => p.every((r) => level.attackerRows.includes(r));
  const mirror = pattern.map((r) => 2 * level.target.row - r);
  add([...pattern]);
  add([...pattern].reverse());
  if (allowed(mirror)) {
    add(mirror);
    add([...mirror].reverse());
  }
  return [...seen.values()];
}
