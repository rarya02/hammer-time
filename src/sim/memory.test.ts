import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config';
import { Memory } from './memory';

describe('Memory', () => {
  it('uses the default 16 x 32 grid with full charge', () => {
    const m = new Memory(resolveConfig());
    expect(m.rows).toBe(16);
    expect(m.cols).toBe(32);
    for (let i = 0; i < m.charge.length; i++) expect(m.charge[i]).toBe(1);
  });

  it('draws thresholds deterministically from the seed', () => {
    const a = new Memory(resolveConfig({ seed: 5 }));
    const b = new Memory(resolveConfig({ seed: 5 }));
    const c = new Memory(resolveConfig({ seed: 6 }));
    expect(Array.from(a.threshold)).toEqual(Array.from(b.threshold));
    expect(Array.from(a.threshold)).not.toEqual(Array.from(c.threshold));
  });

  it('keeps thresholds inside the configured range', () => {
    const m = new Memory(resolveConfig({ thresholds: { min: 0.7, max: 0.9 } }));
    for (const t of m.threshold) {
      expect(t).toBeGreaterThanOrEqual(0.7);
      expect(t).toBeLessThan(0.9);
    }
  });

  it('applies overrides', () => {
    const m = new Memory(resolveConfig({ overrides: [{ row: 3, col: 4, threshold: 0.1, bit: 1 }] }));
    expect(m.cell(3, 4).threshold).toBe(0.1);
    expect(m.cell(3, 4).bit).toBe(1);
  });

  it('flips a cell once its loss reaches the threshold and keeps it flipped', () => {
    const m = new Memory(resolveConfig({ overrides: [{ row: 2, col: 0, threshold: 0.3, bit: 1 }] }));
    expect(m.disturbRow(2, 0.2)).toEqual([]);
    const flips = m.disturbRow(2, 0.1);
    expect(flips).toEqual([{ row: 2, col: 0 }]);
    expect(m.cell(2, 0).bit).toBe(0);
    expect(m.cell(2, 0).flipped).toBe(true);
    m.restoreAll();
    expect(m.cell(2, 0).flipped).toBe(true);
    expect(m.cell(2, 0).bit).toBe(0);
    expect(m.disturbRow(2, 0.5)).toEqual([]);
  });

  it('restores charge on refresh', () => {
    const m = new Memory(resolveConfig());
    m.disturbRow(1, 0.2);
    expect(m.cell(1, 0).charge).toBeCloseTo(0.8);
    m.restoreRow(1);
    expect(m.cell(1, 0).charge).toBe(1);
  });
});
