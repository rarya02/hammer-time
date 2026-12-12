import { describe, expect, it } from 'vitest';
import { FLIP_LINE, dieGeometry, wellLevel } from './die';

describe('well level', () => {
  it('draws a full cell full', () => {
    expect(wellLevel(1, 0.18)).toBe(1);
  });

  it('puts the level exactly on the flip line at the moment the lock bit flips', () => {
    const threshold = 0.18;
    expect(wellLevel(1 - threshold, threshold)).toBeCloseTo(FLIP_LINE, 10);
    // Half drained is halfway between full and the line.
    expect(wellLevel(1 - threshold / 2, threshold)).toBeCloseTo((1 + FLIP_LINE) / 2, 10);
  });

  it('never draws a well empty or overfull', () => {
    expect(wellLevel(0, 0.18)).toBeGreaterThan(0);
    expect(wellLevel(1.2, 0.18)).toBe(1);
  });
});

describe('die geometry', () => {
  it('keeps rows at least 24px tall on a phone, where wells are narrow and a row is a touch target', () => {
    const g = dieGeometry(300, 16, 32);
    expect(g.cellW).toBeLessThan(10);
    expect(g.cellH).toBeGreaterThanOrEqual(24);
    expect(g.height).toBe(16 * g.cellH + g.pad * 2);
  });

  it('shortens rows to fit a short window, but never below 18px', () => {
    expect(dieGeometry(860, 16, 32, 22).cellH).toBe(22);
    expect(dieGeometry(860, 16, 32, 12).cellH).toBe(18);
  });
});
