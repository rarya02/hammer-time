import { describe, expect, it } from 'vitest';
import { Rng, Simulation, grapheneGuarantee, resolveConfig } from '../sim';
import { ATTACK_LEVELS } from './index';

/**
 * Proof that "The Wall" cannot be beaten.
 *
 * Assumptions, all checked below:
 *   A1. counters + 1 > W / T, with W = 64 workload activations per window
 *       (one per tick) and T = 8: 8 + 1 > 8. So the Misra-Gries spillover count
 *       stays below T and every row reaching T activations is tracked.
 *   A2. radius = 2, because d2 > 0. Every row that can disturb a victim
 *       directly also refreshes that victim when it triggers.
 *   A3. Counters reset in the same tick as the regular refresh.
 *   A4. refreshDisturbs is on: Graphene's own refreshes are activations that
 *       disturb their neighbors. The bound includes them, plus the d2 effect.
 *
 * Under these assumptions grapheneGuarantee gives an upper bound on charge
 * loss for any cell, whatever the access pattern. If the bound is below the
 * weakest threshold in the array, no bit can flip. We then check empirically
 * that observed loss never exceeds the bound across a large pattern search.
 */
const wall = ATTACK_LEVELS.find((l) => l.id === 'the-wall')!;
const config = resolveConfig(wall.sim);
if (wall.defense.id !== 'graphene') throw new Error('The Wall must use Graphene');
const g = wall.defense;

const guarantee = grapheneGuarantee({
  counters: g.counters,
  threshold: g.threshold,
  radius: g.radius,
  refreshInterval: config.refreshInterval,
  d1: config.disturbance.d1,
  d2: config.disturbance.d2,
  doubleSidedBoost: config.disturbance.doubleSidedBoost,
  refreshDisturbs: config.refreshDisturbs,
});

function freshSim() {
  return new Simulation(wall.sim, wall.defense);
}

describe('The Wall: assumptions', () => {
  it('A1: has enough counters for the window and threshold', () => {
    expect(g.counters + 1).toBeGreaterThan(config.refreshInterval / g.threshold);
  });

  it('A2: covers distance-2 disturbance with radius 2', () => {
    expect(config.disturbance.d2).toBeGreaterThan(0);
    expect(g.radius).toBeGreaterThanOrEqual(2);
  });

  it('A3: resets counters on the regular refresh tick', () => {
    const sim = freshSim();
    sim.runPattern([5, 7, 9], config.refreshInterval);
    const info = sim.defense.inspect();
    if (info.id !== 'graphene') throw new Error('wrong defense');
    expect(info.spillover).toBe(0);
    expect(info.entries.every((e) => e.count === 0)).toBe(true);
  });

  it('A4: models refresh side effects and the d2 effect', () => {
    expect(config.refreshDisturbs).toBe(true);
    expect(guarantee.valid).toBe(true);
    expect(guarantee.violations).toEqual([]);
  });
});

describe('The Wall: bound', () => {
  it('worst case loss is below the weakest cell threshold', () => {
    const minThreshold = freshSim().memory.minThreshold();
    expect(minThreshold).toBeCloseTo(0.45, 5);
    expect(guarantee.maxLoss).toBeLessThan(minThreshold);
  });

  it('matches the number quoted in the concede explanation', () => {
    expect(guarantee.maxLoss.toFixed(2)).toBe('0.42');
    expect(wall.concede?.explanation).toContain('0.42');
  });

  it('includes a non zero term for refresh side effects', () => {
    const withoutInduced = grapheneGuarantee({ ...guaranteeInput(), refreshDisturbs: false });
    expect(guarantee.maxLoss).toBeGreaterThan(withoutInduced.maxLoss);
  });
});

function guaranteeInput() {
  return {
    counters: g.counters,
    threshold: g.threshold,
    radius: g.radius,
    refreshInterval: config.refreshInterval,
    d1: config.disturbance.d1,
    d2: config.disturbance.d2,
    doubleSidedBoost: config.disturbance.doubleSidedBoost,
    refreshDisturbs: config.refreshDisturbs,
  };
}

/** Run a pattern for the full budget. Returns flips and the worst loss seen at any tick. */
function attack(pattern: number[], trackLoss: boolean) {
  const sim = freshSim();
  let worst = 0;
  for (let i = 0; i < wall.tickBudget; i++) {
    sim.step(pattern[i % pattern.length]);
    if (trackLoss) worst = Math.max(worst, sim.memory.maxLoss());
  }
  return { flips: sim.stats.flips, worst };
}

describe('The Wall: empirical search', () => {
  const rows = wall.attackerRows;

  it('holds against every canonical attack', () => {
    const canonical = [
      [5, 7], // double-sided
      [5], // single-sided
      [5, 7, 11], // TRRespass style with one decoy
      [5, 7, 0, 1, 2, 3, 9, 10, 11, 12], // many-sided, 8 decoys
      [5, 7, 3, 9, 1, 11, 13, 15, 0, 2], // many-sided flood
      [4, 8], // Half-Double far aggressors
      [4, 8, 12], // Half-Double with decoy
      [3, 9], // distance 3, induces refreshes of rows near the victim
      [3, 4, 8, 9], // mix of distance 2 and 3
      [2, 3, 9, 10], // distance 3 and 4
    ];
    for (const p of canonical) {
      const r = attack(p, true);
      expect(r.flips, JSON.stringify(p)).toBe(0);
      expect(r.worst, JSON.stringify(p)).toBeLessThanOrEqual(guarantee.maxLoss + 1e-9);
    }
  });

  it('holds against every pattern of length 1 and 2', () => {
    for (const a of rows) {
      for (const b of [undefined, ...rows]) {
        const p = b === undefined ? [a] : [a, b];
        expect(attack(p, false).flips, JSON.stringify(p)).toBe(0);
      }
    }
  });

  it('holds against 400 random patterns and never exceeds the bound', () => {
    const rng = new Rng(2020);
    for (let i = 0; i < 400; i++) {
      const len = 1 + rng.int(wall.maxPatternLength);
      const p = Array.from({ length: len }, () => rows[rng.int(rows.length)]);
      const r = attack(p, true);
      expect(r.flips, JSON.stringify(p)).toBe(0);
      expect(r.worst, JSON.stringify(p)).toBeLessThanOrEqual(guarantee.maxLoss + 1e-9);
    }
  });

  it('holds against 2000 random patterns biased toward the victim', () => {
    const rng = new Rng(2021);
    const near = [2, 3, 4, 5, 7, 8, 9, 10];
    for (let i = 0; i < 2000; i++) {
      const len = 1 + rng.int(wall.maxPatternLength);
      const p = Array.from({ length: len }, () =>
        rng.next() < 0.7 ? near[rng.int(near.length)] : rows[rng.int(rows.length)],
      );
      expect(attack(p, false).flips, JSON.stringify(p)).toBe(0);
    }
  });
});

describe('Graphene: the assumptions matter', () => {
  it('reports a violation when there are too few counters', () => {
    const bad = grapheneGuarantee({ ...guaranteeInput(), counters: 2 });
    expect(bad.valid).toBe(false);
    expect(bad.violations.some((v) => v.startsWith('A1'))).toBe(true);
  });

  it('reports a violation when the radius misses distance-2 disturbance', () => {
    const bad = grapheneGuarantee({ ...guaranteeInput(), radius: 1 });
    expect(bad.valid).toBe(false);
    expect(bad.violations.some((v) => v.startsWith('A2'))).toBe(true);
  });

  it('a radius 1 Graphene falls to Half-Double style refreshes on a leakier chip', () => {
    const sim = new Simulation(
      { ...wall.sim, disturbance: { d2: 0.003 }, overrides: [{ row: 6, col: 16, threshold: 0.15 }] },
      { id: 'graphene', counters: 8, threshold: 8, radius: 1 },
    );
    sim.runPattern([4, 8], wall.tickBudget);
    expect(sim.isFlipped(6, 16)).toBe(true);
  });
});
