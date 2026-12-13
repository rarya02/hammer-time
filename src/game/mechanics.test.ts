import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { MECHANICS, calloutsFor, learnedByOpening, learnedByWinning, mechanicSource } from './mechanics';

const IDS = [...ATTACK_LEVELS, ...DEFEND_LEVELS].map((l) => l.id);

describe('mechanics', () => {
  it('ties every entry to a real level and gives it one sentence', () => {
    expect(new Set(MECHANICS.map((m) => m.id)).size).toBe(MECHANICS.length);
    for (const m of MECHANICS) {
      expect(IDS, m.id).toContain(m.at);
      // One sentence: it ends with a full stop and has no other.
      expect(m.line.endsWith('.'), m.id).toBe(true);
      expect(m.line.slice(0, -1), m.id).not.toMatch(/[.!?]\s/);
      expect(m.line.length, m.id).toBeLessThanOrEqual(130);
    }
  });

  it('introduces every defense on the level where it first appears', () => {
    const firstWith = (id: string) => ATTACK_LEVELS.find((l) => l.defense.id === id)!.id;
    expect(MECHANICS.find((m) => m.id === 'refresh-rate')!.at).toBe(firstWith('refreshRate'));
    expect(MECHANICS.find((m) => m.id === 'para')!.at).toBe(firstWith('para'));
    expect(MECHANICS.find((m) => m.id === 'trr')!.at).toBe(firstWith('trr'));
    expect(MECHANICS.find((m) => m.id === 'graphene')!.at).toBe(firstWith('graphene'));
  });

  it('announces a mechanic once', () => {
    expect(calloutsFor('table-flood', []).map((m) => m.id)).toEqual(['trr']);
    expect(calloutsFor('table-flood', ['trr'])).toEqual([]);
    // The tutorial teaches the first contract, so it has no callouts.
    expect(calloutsFor('first-hammer', [])).toEqual([]);
  });

  it('files a lesson in the manual when it is met, or when the level that teaches it is closed', () => {
    expect(learnedByOpening('first-hammer')).toEqual(['hammering', 'lock-bit', 'pattern']);
    // Opening a later level also files what the earlier ones taught.
    expect(learnedByOpening('sandwich')).toEqual(['hammering', 'lock-bit', 'pattern', 'refresh']);
    expect(learnedByWinning('sandwich')).toEqual(['double-sided']);
    expect(learnedByOpening('faster-refresh')).toContain('double-sided');
    expect(learnedByOpening('blast-radius').length).toBe(MECHANICS.length);
  });

  it('knows where each one turns up', () => {
    expect(mechanicSource(MECHANICS.find((m) => m.id === 'trr')!)).toEqual({ number: 5, act: 1 });
    expect(mechanicSource(MECHANICS.find((m) => m.id === 'radius')!)).toEqual({ number: 10, act: 2 });
  });
});
