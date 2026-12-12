import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { MECHANICS } from './mechanics';
import { ACT_END, BRIEFS, CHIPS, NUDGES, SANDBOX_BRIEF, SHOW_ME_LINE, TITLE_LINES, TUTORIAL_ROW, TUTORIAL_STEPS, VENDOR, mapLine } from './story';

const LEVELS = [...ATTACK_LEVELS, ...DEFEND_LEVELS];

/** En and em dashes, built from code points so this file contains neither. */
const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

function allText(): string[] {
  const lines: string[] = [VENDOR.mark, VENDOR.full];
  for (const b of Object.values(BRIEFS)) lines.push(...b.pre, ...b.win, ...b.fail);
  for (const s of TUTORIAL_STEPS) lines.push(s.title, s.body);
  for (const c of Object.values(CHIPS)) lines.push(c.code, c.name);
  lines.push(...Object.values(NUDGES), ...SANDBOX_BRIEF);
  for (const m of MECHANICS) lines.push(m.title, m.line, m.more);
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

  it('gives every level a nudge, and never repeats a handler line', () => {
    for (const l of LEVELS) expect(NUDGES[l.id], l.id).toBeDefined();
    const spoken = Object.values(BRIEFS).flatMap((b) => [...b.pre, ...b.win, ...b.fail]);
    expect(new Set(spoken).size).toBe(spoken.length);
  });

  it('never lets PARITY use a contraction', () => {
    const spoken = [
      ...Object.values(BRIEFS).flatMap((b) => [...b.pre, ...b.win, ...b.fail]),
      ...Object.values(NUDGES),
      ...SANDBOX_BRIEF,
      TITLE_LINES.fresh,
      TITLE_LINES.back,
      SHOW_ME_LINE,
      mapLine(null),
      mapLine({ kind: 'attack', name: 'QUARTZ' }),
      mapLine({ kind: 'defend', name: 'ADAMANT A' }),
      ...ACT_END[1],
      ...ACT_END[2],
    ];
    // A possessive ("the attacker's loop") is fine. "You're", "don't", "it's", "I'll" are not.
    const contraction = /\b(\w+n't|(I|you|we|they|he|she|it|that|there|what|who|let)'(s|re|ll|ve|d|m))\b/i;
    for (const line of spoken) expect(line, line).not.toMatch(contraction);
    expect(TITLE_LINES.fresh).toBe('You are late. The chip is already on the bench.');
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
