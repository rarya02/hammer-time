import { describe, expect, it } from 'vitest';
import { Simulation } from './simulation';
import type { SimConfigInput } from './types';

const D1 = 0.004;
const quiet: SimConfigInput = { refreshInterval: 1000, refreshDisturbs: false };

function loss(sim: Simulation, row: number): number {
  return 1 - sim.cell(row, 0).charge;
}

describe('Simulation basics', () => {
  it('activating row r disturbs only r-1 and r+1 by default', () => {
    const sim = new Simulation(quiet);
    sim.step(5);
    expect(loss(sim, 4)).toBeCloseTo(D1);
    expect(loss(sim, 6)).toBeCloseTo(D1);
    expect(loss(sim, 3)).toBe(0);
    expect(loss(sim, 7)).toBe(0);
    expect(loss(sim, 5)).toBe(0);
  });

  it('activating a row restores its own charge', () => {
    const sim = new Simulation(quiet);
    sim.step(4);
    expect(loss(sim, 5)).toBeGreaterThan(0);
    sim.step(5);
    expect(loss(sim, 5)).toBe(0);
  });

  it('handles edge rows', () => {
    const sim = new Simulation(quiet);
    sim.step(0);
    sim.step(15);
    expect(loss(sim, 1)).toBeCloseTo(D1);
    expect(loss(sim, 14)).toBeCloseTo(D1);
  });

  it('supports an optional distance 2 effect', () => {
    const sim = new Simulation({ ...quiet, disturbance: { d2: 0.001 } });
    sim.step(5);
    expect(loss(sim, 3)).toBeCloseTo(0.001);
    expect(loss(sim, 7)).toBeCloseTo(0.001);
  });

  it('double sided hammering is much stronger than single sided', () => {
    const single = new Simulation(quiet);
    single.runPattern([5, 10], 40);
    const double = new Simulation(quiet);
    double.runPattern([5, 7], 40);
    expect(loss(double, 6)).toBeGreaterThan(2.5 * loss(single, 6));
  });

  it('restores all charge every refreshInterval ticks, but flips persist', () => {
    const sim = new Simulation({
      refreshInterval: 64,
      overrides: [{ row: 6, col: 0, threshold: 0.3 }],
    });
    sim.runPattern([5, 7], 64);
    expect(sim.isFlipped(6, 0)).toBe(true);
    expect(loss(sim, 4)).toBe(0);
    expect(sim.cell(6, 1).charge).toBe(1);
    expect(sim.isFlipped(6, 0)).toBe(true);
  });

  it('a refresh window caps the per window budget', () => {
    const sim = new Simulation({ refreshInterval: 10, overrides: [{ row: 6, col: 0, threshold: 0.2 }] });
    sim.runPattern([5, 7], 1000);
    // 10 activations per window at most 0.012 each = 0.12 < 0.2
    expect(sim.stats.flips).toBe(0);
  });

  it('reports stats', () => {
    const sim = new Simulation({ refreshInterval: 64 });
    sim.runPattern([5, 7], 20);
    expect(sim.stats).toMatchObject({ ticks: 20, activations: 20, flips: 0, defensiveRefreshes: 0, overheadPct: 0 });
    sim.step(null);
    expect(sim.stats.ticks).toBe(21);
    expect(sim.stats.activations).toBe(20);
  });

  it('is deterministic', () => {
    const run = () => {
      const sim = new Simulation({ seed: 9, thresholds: { weakFraction: 0.1 } }, { id: 'para', p: 0.1 });
      sim.runPattern([3, 5, 9], 640);
      return { stats: sim.stats, charge: Array.from(sim.memory.charge) };
    };
    expect(run()).toEqual(run());
  });

  it('emits events for activations, flips and refreshes', () => {
    const sim = new Simulation({ refreshInterval: 4, overrides: [{ row: 6, col: 3, threshold: 0.001 }] });
    const ev = [...sim.step(5), ...sim.step(7), ...sim.step(5), ...sim.step(7)];
    expect(ev.filter((e) => e.type === 'activate')).toHaveLength(4);
    expect(ev).toContainEqual({ type: 'flip', tick: 1, row: 6, col: 3 });
    expect(ev).toContainEqual({ type: 'fullRefresh', tick: 4, cause: 'window' });
  });

  it('counts down to the next regular refresh', () => {
    const sim = new Simulation({ refreshInterval: 8 });
    expect(sim.ticksUntilRefresh).toBe(8);
    sim.runPattern([1], 3);
    expect(sim.ticksUntilRefresh).toBe(5);
    sim.runPattern([1], 5);
    expect(sim.ticksUntilRefresh).toBe(8);
  });
});

describe('pairWindow', () => {
  it('boosts a hit when the other side was activated exactly pairWindow ticks ago', () => {
    const sim = new Simulation({ ...quiet, disturbance: { pairWindow: 4 } });
    sim.step(7); // tick 1
    sim.runPattern([12, 13, 12], 3); // ticks 2..4, far away
    sim.step(5); // tick 5, 4 ticks after row 7
    expect(loss(sim, 6)).toBeCloseTo(D1 + 3 * D1);
  });

  it('does not boost once the other side is older than pairWindow', () => {
    const sim = new Simulation({ ...quiet, disturbance: { pairWindow: 4 } });
    sim.step(7); // tick 1
    sim.runPattern([12, 13, 12, 13], 4); // ticks 2..5
    sim.step(5); // tick 6, 5 ticks after row 7
    expect(loss(sim, 6)).toBeCloseTo(D1 + D1);
  });

  it('keeps the double sided boost through decoys shorter than pairWindow', () => {
    // Default pairWindow is 8. Pattern of length 8 with 6 decoys between the pair.
    const pattern = [5, 7, 11, 12, 13, 14, 0, 1];
    const sim = new Simulation(quiet);
    sim.runPattern(pattern, pattern.length * 10);
    // First hit from 5 is unboosted, every later hit on row 6 is boosted.
    expect(loss(sim, 6)).toBeCloseTo(D1 + 19 * 3 * D1);
  });
});
