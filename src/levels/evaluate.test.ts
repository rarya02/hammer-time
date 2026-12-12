import { describe, expect, it } from 'vitest';
import type { DefenseSpec } from '../sim';
import {
  DEFEND_LEVELS,
  PARA_SEEDS,
  checkSizing,
  evaluateDefense,
  evaluationSeeds,
  minGrapheneCounters,
  runDefense,
  starsFor,
} from './index';

const level = (id: string) => DEFEND_LEVELS.find((l) => l.id === id)!;
const hold = level('hold-the-line');
const flood = level('flood-warning');
const blast = level('blast-radius');

describe('stars', () => {
  it('awards stars relative to par', () => {
    expect(starsFor(10, 15)).toBe(3);
    expect(starsFor(25, 15)).toBe(2);
    expect(starsFor(60, 15)).toBe(1);
  });
});

describe('sizing rules, scoped to the attack class', () => {
  it('a TRR table as big as the class passes on Defender 1 and earns 3 stars', () => {
    const spec: DefenseSpec = { id: 'trr', tableSize: 2, threshold: 11 };
    expect(checkSizing(hold, spec).sound).toBe(true);
    const v = evaluateDefense(hold, spec);
    expect(v.held).toBe(true);
    expect(v.overheadPct).toBeCloseTo(12.5);
    expect(v.stars).toBe(3);
  });

  it('the same 2 entry TRR is undersized for the many-sided class', () => {
    const s = checkSizing(flood, { id: 'trr', tableSize: 2, threshold: 8 });
    expect(s.sound).toBe(false);
    expect(s.reason).toMatch(/many-sided attacker can use 5/);
    expect(checkSizing(flood, { id: 'trr', tableSize: 5, threshold: 7 }).sound).toBe(true);
  });

  it('caps an undersized Graphene that happens to hold at 2 stars', () => {
    // One counter tracks only row 5, which is enough against this exact script.
    const spec: DefenseSpec = { id: 'graphene', counters: 1, threshold: 11, radius: 1 };
    const v = evaluateDefense(hold, spec);
    expect(v.held).toBe(true);
    expect(v.overheadPct).toBeLessThanOrEqual(hold.par);
    expect(v.sizing.sound).toBe(false);
    expect(v.sizing.reason).toMatch(/needs at least 5/);
    expect(v.stars).toBe(2);
  });

  it('the same thing happens on Defender 3', () => {
    const v = evaluateDefense(blast, { id: 'graphene', counters: 1, threshold: 17, radius: 2 });
    expect(v.held).toBe(true);
    expect(v.sizing.sound).toBe(false);
    expect(v.stars).toBe(2);
  });

  it('requires radius 2 when distance-2 disturbance exists', () => {
    const s = checkSizing(blast, { id: 'graphene', counters: 8, threshold: 8, radius: 1 });
    expect(s.sound).toBe(false);
    expect(s.reason).toMatch(/two away/);
  });

  it('computes the minimum Graphene counters from counters + 1 > W / T', () => {
    expect(minGrapheneCounters(64, 11)).toBe(5);
    expect(minGrapheneCounters(64, 8)).toBe(8);
    expect(minGrapheneCounters(64, 22)).toBe(2);
  });

  it('treats faster refresh and no defense as having nothing to size', () => {
    expect(checkSizing(hold, { id: 'refreshRate', multiplier: 3 }).sound).toBe(true);
    expect(checkSizing(hold, { id: 'none' }).sound).toBe(true);
  });
});

describe('PARA is judged on 20 seeds', () => {
  it('evaluates PARA on 20 seeds starting at the level seed, everything else on one', () => {
    const seeds = evaluationSeeds(flood, { id: 'para', p: 0.1 });
    expect(seeds).toHaveLength(PARA_SEEDS);
    expect(seeds[0]).toBe(822);
    expect(new Set(seeds).size).toBe(PARA_SEEDS);
    expect(evaluationSeeds(flood, { id: 'trr', tableSize: 5, threshold: 7 })).toEqual([822]);
  });

  it('a p that only survives the level seed by luck counts as a breach', () => {
    const spec: DefenseSpec = { id: 'para', p: 0.13 };
    expect(runDefense(flood, spec).flips).toBe(0); // lucky on the level seed
    const v = evaluateDefense(flood, spec);
    expect(v.held).toBe(false);
    expect(v.breachedRuns).toBeGreaterThan(0);
    expect(v.stars).toBe(0);
  });

  it('a p high enough to hold on every seed is held, scored on mean overhead', () => {
    const v = evaluateDefense(flood, { id: 'para', p: 0.29 });
    expect(v.held).toBe(true);
    expect(v.runs).toHaveLength(PARA_SEEDS);
    const mean = v.runs.reduce((s, r) => s + r.overheadPct, 0) / PARA_SEEDS;
    expect(v.overheadPct).toBeCloseTo(mean);
  });

  it('no PARA setting holds Defender 3', () => {
    for (const p of [0.1, 0.3, 0.5]) expect(evaluateDefense(blast, { id: 'para', p }).held).toBe(false);
  });
});

describe('par is the best sound answer, rounded up', () => {
  const bestSound: Record<string, DefenseSpec[]> = {
    'hold-the-line': [
      { id: 'trr', tableSize: 2, threshold: 11 },
      { id: 'graphene', counters: 5, threshold: 11, radius: 1 },
    ],
    'flood-warning': [
      { id: 'trr', tableSize: 5, threshold: 7 },
      { id: 'graphene', counters: 6, threshold: 10, radius: 1 },
    ],
    'blast-radius': [{ id: 'graphene', counters: 2, threshold: 22, radius: 2 }],
  };
  for (const l of DEFEND_LEVELS) {
    it(`${l.id}: par ${l.par} = ceil(best sound overhead)`, () => {
      for (const spec of bestSound[l.id]) {
        const v = evaluateDefense(l, spec);
        expect(v.held && v.sizing.sound).toBe(true);
        expect(Math.ceil(v.overheadPct)).toBe(l.par);
      }
    });
  }
});
