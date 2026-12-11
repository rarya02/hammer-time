import { describe, expect, it } from 'vitest';
import { Rng } from '../rng';
import { Simulation } from '../simulation';
import type { DefenseContext, TrrEntry } from '../types';
import { GrapheneDefense, ParaDefense, RefreshRateDefense, TrrDefense } from './index';

function ctx(tick: number, rows = 16): DefenseContext {
  return { tick, rows, refreshInterval: 64, windowTick: tick % 64, rng: new Rng(1) };
}

describe('RefreshRateDefense', () => {
  it('adds evenly spaced extra refreshes', () => {
    expect(new RefreshRateDefense(2).boundaries(64)).toEqual([32]);
    expect(new RefreshRateDefense(4).boundaries(64)).toEqual([16, 32, 48]);
    expect(new RefreshRateDefense(1).boundaries(64)).toEqual([]);
  });

  it('costs rows x extra refreshes in overhead', () => {
    const sim = new Simulation({ refreshInterval: 64 }, { id: 'refreshRate', multiplier: 2 });
    sim.runPattern([5, 7], 640);
    expect(sim.stats.defensiveRefreshes).toBe(10 * 16);
    expect(sim.stats.overheadPct).toBeCloseTo(25);
  });

  it('restores charge mid window', () => {
    const sim = new Simulation({ refreshInterval: 64 }, { id: 'refreshRate', multiplier: 2 });
    sim.runPattern([5, 7], 32);
    expect(sim.cell(6, 0).charge).toBe(1);
  });

  it('reports a countdown to the next extra refresh', () => {
    const sim = new Simulation({ refreshInterval: 64 }, { id: 'refreshRate', multiplier: 2 });
    sim.runPattern([5], 10);
    const info = sim.defense.inspect();
    expect(info).toMatchObject({ id: 'refreshRate', nextExtraIn: 22 });
  });
});

describe('ParaDefense', () => {
  it('never refreshes with p = 0 and always refreshes with p = 1', () => {
    const never = new ParaDefense(0);
    const always = new ParaDefense(1);
    expect(never.onActivate(5, ctx(1))).toEqual([]);
    expect(always.onActivate(5, ctx(1))).toEqual([4, 6]);
  });

  it('refreshes at roughly rate p and records rolls', () => {
    const sim = new Simulation({ refreshInterval: 64, seed: 3 }, { id: 'para', p: 0.2 });
    sim.runPattern([5, 7], 5000);
    const info = sim.defense.inspect();
    if (info.id !== 'para') throw new Error('wrong defense');
    expect(info.hits / 5000).toBeGreaterThan(0.17);
    expect(info.hits / 5000).toBeLessThan(0.23);
    expect(info.rolls.length).toBe(12);
    expect(sim.stats.overheadPct).toBeCloseTo((info.hits * 2 * 100) / 5000);
  });

  it('cannot be fooled by decoys because it is stateless', () => {
    const plain = new Simulation({ refreshInterval: 64, seed: 3 }, { id: 'para', p: 0.5 });
    plain.runPattern([5, 7, 11], 300);
    expect(plain.stats.defensiveRefreshes).toBeGreaterThan(0);
  });
});

describe('TrrDefense', () => {
  it('refreshes neighbors when a tracked row hits the threshold, then resets its count', () => {
    const trr = new TrrDefense(4, 3);
    expect(trr.onActivate(5, ctx(1))).toEqual([]);
    expect(trr.onActivate(5, ctx(2))).toEqual([]);
    expect(trr.onActivate(5, ctx(3))).toEqual([4, 6]);
    const info = trr.inspect();
    if (info.id !== 'trr') throw new Error('wrong defense');
    expect(info.entries).toEqual([{ row: 5, count: 0, insertedAt: 1 }]);
    expect(info.triggers).toBe(1);
  });

  it('evicts the lowest count entry', () => {
    const trr = new TrrDefense(2, 100);
    trr.onActivate(1, ctx(1));
    trr.onActivate(2, ctx(2));
    trr.onActivate(1, ctx(3)); // 1 has count 2, 2 has count 1
    trr.onActivate(9, ctx(4)); // evicts 2
    const info = trr.inspect();
    if (info.id !== 'trr') throw new Error('wrong defense');
    expect(info.entries.map((e) => e.row).sort()).toEqual([1, 9]);
    expect(info.lastEvicted).toBe(2);
  });

  it('breaks eviction ties by evicting the oldest entry among the lowest counts', () => {
    const entries: TrrEntry[] = [
      { row: 10, count: 2, insertedAt: 1 },
      { row: 11, count: 1, insertedAt: 5 },
      { row: 12, count: 1, insertedAt: 3 },
      { row: 13, count: 1, insertedAt: 4 },
    ];
    expect(TrrDefense.victimIndex(entries)).toBe(2);

    const trr = new TrrDefense(3, 100);
    trr.onActivate(1, ctx(1));
    trr.onActivate(2, ctx(2));
    trr.onActivate(3, ctx(3));
    trr.onActivate(4, ctx(4)); // all count 1, row 1 is oldest
    let info = trr.inspect();
    if (info.id !== 'trr') throw new Error('wrong defense');
    expect(info.lastEvicted).toBe(1);
    trr.onActivate(5, ctx(5)); // now row 2 is oldest
    info = trr.inspect();
    if (info.id !== 'trr') throw new Error('wrong defense');
    expect(info.lastEvicted).toBe(2);
    expect(info.entries.map((e) => e.row).sort()).toEqual([3, 4, 5]);
  });

  it('with n entries, cycling n + 1 rows keeps every count at 1 (TRRespass)', () => {
    const trr = new TrrDefense(2, 2);
    const pattern = [5, 7, 11];
    for (let t = 1; t <= 300; t++) {
      expect(trr.onActivate(pattern[(t - 1) % 3], ctx(t))).toEqual([]);
    }
  });

  it('catches the same pattern when the table is big enough', () => {
    const trr = new TrrDefense(3, 2);
    const pattern = [5, 7, 11];
    let caught = 0;
    for (let t = 1; t <= 30; t++) {
      const order = trr.onActivate(pattern[(t - 1) % 3], ctx(t));
      if (order !== 'all') caught += order.length;
    }
    expect(caught).toBe(30);
  });

  it('clears the table at each regular refresh', () => {
    const sim = new Simulation({ refreshInterval: 8 }, { id: 'trr', tableSize: 4, threshold: 100 });
    sim.runPattern([5, 7], 7);
    let info = sim.defense.inspect();
    if (info.id !== 'trr') throw new Error('wrong defense');
    expect(info.entries.length).toBe(2);
    sim.step(5);
    info = sim.defense.inspect();
    if (info.id !== 'trr') throw new Error('wrong defense');
    expect(info.entries.length).toBe(0);
  });
});

describe('GrapheneDefense', () => {
  it('tracks rows Misra-Gries style with a spillover counter', () => {
    const g = new GrapheneDefense(2, 100, 1);
    g.onActivate(1, ctx(1));
    g.onActivate(2, ctx(2));
    g.onActivate(3, ctx(3)); // no entry equals spillover 0, spillover becomes 1
    let info = g.inspect();
    if (info.id !== 'graphene') throw new Error('wrong defense');
    expect(info.spillover).toBe(1);
    expect(info.entries).toEqual([
      { row: 1, count: 1 },
      { row: 2, count: 1 },
    ]);
    g.onActivate(3, ctx(4)); // entry with count 1 equals spillover, replaced with count 2
    info = g.inspect();
    if (info.id !== 'graphene') throw new Error('wrong defense');
    expect(info.entries).toEqual([
      { row: 3, count: 2 },
      { row: 2, count: 1 },
    ]);
  });

  it('refreshes rows within the radius, nearest first, at every multiple of the threshold', () => {
    const g = new GrapheneDefense(4, 3, 2);
    const out: unknown[] = [];
    for (let t = 1; t <= 6; t++) out.push(g.onActivate(5, ctx(t)));
    expect(out[2]).toEqual([4, 6, 3, 7]);
    expect(out[5]).toEqual([4, 6, 3, 7]);
    expect(out.filter((o) => Array.isArray(o) && o.length > 0)).toHaveLength(2);
  });

  it('cannot be flooded by decoys when counters are sufficient', () => {
    // 64 activations per window, threshold 8, 8 counters: 8 + 1 > 64 / 8.
    const sim = new Simulation({ refreshInterval: 64 }, { id: 'graphene', counters: 8, threshold: 8, radius: 1 });
    sim.runPattern([5, 7, 1, 3, 9, 11, 13, 15, 0, 2], 64);
    const info = sim.defense.inspect();
    if (info.id !== 'graphene') throw new Error('wrong defense');
    expect(info.triggers).toBeGreaterThan(0);
    expect(info.spillover).toBeLessThan(8);
  });

  it('resets counters at each regular refresh', () => {
    const sim = new Simulation({ refreshInterval: 8 }, { id: 'graphene', counters: 2, threshold: 100, radius: 1 });
    sim.runPattern([5, 7, 9], 8);
    const info = sim.defense.inspect();
    if (info.id !== 'graphene') throw new Error('wrong defense');
    expect(info.spillover).toBe(0);
    expect(info.entries.every((e) => e.row === -1 && e.count === 0)).toBe(true);
  });
});
