import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { BRIEFS, CHIPS, TUTORIAL_ROW, TUTORIAL_STEPS, VENDOR } from './story';

const LEVELS = [...ATTACK_LEVELS, ...DEFEND_LEVELS];

/** En and em dashes, built from code points so this file contains neither. */
const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

function allText(): string[] {
  const lines: string[] = [VENDOR.mark, VENDOR.full];
  for (const b of Object.values(BRIEFS)) lines.push(...b.pre, ...b.win, ...b.fail);
  for (const s of TUTORIAL_STEPS) lines.push(s.title, s.body);
  for (const c of Object.values(CHIPS)) lines.push(c.code, c.name);
  return lines;
}

describe('story', () => {
  it('gives every level a chip and a briefing', () => {
    for (const l of LEVELS) {
      expect(CHIPS[l.id], l.id).toBeDefined();
      expect(BRIEFS[l.id], l.id).toBeDefined();
    }
  });

  it('follows the real timeline', () => {
    const years = ATTACK_LEVELS.map((l) => CHIPS[l.id].year);
    expect(years[0]).toBe(2014);
    expect(years[1]).toBe(2014);
    expect(CHIPS['half-double'].year).toBe(2021);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
    for (const l of DEFEND_LEVELS) expect(CHIPS[l.id].year).toBeGreaterThan(CHIPS['the-wall'].year);
  });

  it('keeps the handler brief: two or three short lines before a level', () => {
    for (const l of LEVELS) {
      const b = BRIEFS[l.id];
      expect(b.pre.length, l.id).toBeGreaterThanOrEqual(2);
      expect(b.pre.length, l.id).toBeLessThanOrEqual(3);
      expect(b.win.length, l.id).toBeGreaterThanOrEqual(1);
      expect(b.fail.length, l.id).toBeGreaterThanOrEqual(1);
      for (const line of [...b.pre, ...b.win, ...b.fail]) expect(line.length, line).toBeLessThanOrEqual(90);
    }
  });

  it('uses no em or en dashes', () => {
    for (const line of allText()) expect(line).not.toMatch(DASHES);
  });

  it('teaches the first contract in six steps on a row that wins', () => {
    expect(TUTORIAL_STEPS).toHaveLength(6);
    const first = ATTACK_LEVELS[0];
    expect(first.attackerRows).toContain(TUTORIAL_ROW);
    expect(first.solution).toEqual([TUTORIAL_ROW]);
    for (const s of TUTORIAL_STEPS) expect(s.body.length).toBeLessThanOrEqual(70);
  });
});
