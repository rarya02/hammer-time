import { Simulation, grapheneGuarantee, resolveConfig, type DefenseSpec } from '../sim';
import type { DefendLevel } from './types';

/** PARA is random, so a PARA defense must hold on this many seeds to count. */
export const PARA_SEEDS = 20;

export interface SizingResult {
  /** True when the defense would also stop other attackers in the level's attack class. */
  sound: boolean;
  /** Plain language reason when it is not sound. */
  reason?: string;
}

export interface RunResult {
  seed: number;
  flips: number;
  overheadPct: number;
}

export interface DefenseVerdict {
  /** Zero flips on every evaluated run. */
  held: boolean;
  runs: RunResult[];
  /** Runs with at least one flip. */
  breachedRuns: number;
  /** Mean overhead across runs. */
  overheadPct: number;
  sizing: SizingResult;
  /** 0 when not held. Capped at 2 when held but not sound. */
  stars: number;
}

export function starsFor(overheadPct: number, par: number): number {
  if (overheadPct <= par) return 3;
  if (overheadPct <= par * 2) return 2;
  return 1;
}

/** Smallest Graphene counter count that satisfies counters + 1 > W / T. */
export function minGrapheneCounters(window: number, threshold: number): number {
  let k = 1;
  while (!(k + 1 > window / threshold)) k++;
  return k;
}

/**
 * Sizing rules, scoped to the level's attack class:
 *   TRR: the table must hold at least as many rows as an attacker in the
 *     class uses. Otherwise a pattern from the same class can flood it.
 *   Graphene: counters + 1 > W / T (A1), and radius 2 when distance-2
 *     disturbance exists (A2). Otherwise its guarantee does not apply and a
 *     decoy heavy or far aggressor pattern can slip past.
 *   Faster refresh and no defense have nothing to size. PARA is judged by
 *   holding on every seed instead (see evaluateDefense).
 */
export function checkSizing(level: DefendLevel, spec: DefenseSpec): SizingResult {
  const config = resolveConfig(level.sim);
  switch (spec.id) {
    case 'trr':
      if (spec.tableSize < level.attackClass.rows) {
        return {
          sound: false,
          reason: `TRR tracks ${spec.tableSize} row${spec.tableSize === 1 ? '' : 's'}, but a ${level.attackClass.name} attacker can use ${level.attackClass.rows}. A different pattern from the same class could flood the table.`,
        };
      }
      return { sound: true };
    case 'graphene': {
      const g = grapheneGuarantee({
        counters: spec.counters,
        threshold: spec.threshold,
        radius: spec.radius,
        refreshInterval: config.refreshInterval,
        d1: config.disturbance.d1,
        d2: config.disturbance.d2,
        doubleSidedBoost: config.disturbance.doubleSidedBoost,
        refreshDisturbs: config.refreshDisturbs,
      });
      if (g.violations.some((v) => v.startsWith('A1'))) {
        const need = minGrapheneCounters(config.refreshInterval, spec.threshold);
        return {
          sound: false,
          reason: `Graphene has ${spec.counters} counter${spec.counters === 1 ? '' : 's'} for threshold ${spec.threshold} and ${config.refreshInterval} ticks per window. It needs at least ${need}, or decoy rows can push one of the attacker's real rows out before it is caught.`,
        };
      }
      if (g.violations.some((v) => v.startsWith('A2'))) {
        return {
          sound: false,
          reason: 'Rows two away also leak on this chip, but the radius only covers the rows right next to the attacker.',
        };
      }
      return { sound: true };
    }
    default:
      return { sound: true };
  }
}

export function runDefense(level: DefendLevel, spec: DefenseSpec, seed = resolveConfig(level.sim).seed): RunResult {
  const sim = new Simulation({ ...level.sim, seed }, spec);
  sim.runPattern(level.attackPattern, level.tickBudget);
  return { seed, flips: sim.stats.flips, overheadPct: sim.stats.overheadPct };
}

/** Seeds a defense is judged on: the level seed, plus 19 more for PARA. */
export function evaluationSeeds(level: DefendLevel, spec: DefenseSpec): number[] {
  const base = resolveConfig(level.sim).seed;
  const n = spec.id === 'para' ? PARA_SEEDS : 1;
  return Array.from({ length: n }, (_, i) => base + i);
}

export function evaluateDefense(level: DefendLevel, spec: DefenseSpec): DefenseVerdict {
  const runs = evaluationSeeds(level, spec).map((seed) => runDefense(level, spec, seed));
  const breachedRuns = runs.filter((r) => r.flips > 0).length;
  const held = breachedRuns === 0;
  const overheadPct = runs.reduce((sum, r) => sum + r.overheadPct, 0) / runs.length;
  const sizing = checkSizing(level, spec);
  const stars = held ? Math.min(starsFor(overheadPct, level.par), sizing.sound ? 3 : 2) : 0;
  return { held, runs, breachedRuns, overheadPct, sizing, stars };
}
