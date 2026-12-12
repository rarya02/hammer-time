import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS, DEFEND_LEVELS, SANDBOX_PRESETS } from '../levels';
import { Simulation } from '../sim';
import { ACHIEVEMENTS, COLLATERAL_FLIPS, canonicalPattern, earnedByWin, earnedFromState } from './achievements';
import { MECHANICS } from './mechanics';
import { SHARE_URL, shareText, starTotals } from './share';

const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
const CONTRACTION = /\b(\w+n't|(I|you|we|they|he|she|it|that|there|what|who|let)'(s|re|ll|ve|d|m))\b/i;
const three = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { completed: true, stars: 3 }]));

describe('commendations', () => {
  it('has eight, each with a name, a plain requirement and a note in PARITY\'s voice', () => {
    expect(ACHIEVEMENTS).toHaveLength(8);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(8);
    for (const a of ACHIEVEMENTS) {
      for (const text of [a.title, a.requirement, a.note]) {
        expect(text, a.id).not.toMatch(DASHES);
        expect(text, a.id).not.toMatch(CONTRACTION);
      }
      expect(a.note.length, a.id).toBeLessThanOrEqual(90);
    }
  });

  it('counts the same loop started at a different step as one pattern', () => {
    expect(canonicalPattern([7, 5])).toBe(canonicalPattern([5, 7]));
    expect(canonicalPattern([5, 7, 11])).toBe(canonicalPattern([11, 5, 7]));
    expect(canonicalPattern([5, 7, 11])).not.toBe(canonicalPattern([5, 11, 7]));
  });

  it('awards Stubborn only for a concession after five different patterns', () => {
    const four = { 'the-wall': { completed: true, conceded: true, tried: ['05', '05,07', '04,08', '05,07,11', ] } };
    expect(earnedFromState(four, [])).toEqual(['other-chair']);
    const five = { 'the-wall': { ...four['the-wall'], tried: [...four['the-wall'].tried, '03,09'] } };
    expect(earnedFromState(five, [])).toEqual(['other-chair', 'stubborn']);
  });

  it('awards the clean sweeps only when every level has three stars', () => {
    const attacks = ATTACK_LEVELS.filter((l) => l.solution).map((l) => l.id);
    expect(earnedFromState(three(attacks), [])).toContain('clean-break');
    expect(earnedFromState({ ...three(attacks), sandwich: { completed: true, stars: 2 } }, [])).not.toContain('clean-break');
    expect(earnedFromState(three(DEFEND_LEVELS.map((l) => l.id)), [])).toContain('tight-ship');
    expect(earnedFromState({}, [])).toEqual([]);
  });

  it('awards Paper trail for a full manual', () => {
    expect(earnedFromState({}, MECHANICS.map((m) => m.id))).toEqual(['paper-trail']);
    expect(earnedFromState({}, MECHANICS.slice(1).map((m) => m.id))).toEqual([]);
  });

  it('awards Be a crowd for exactly three rows on Table Flood', () => {
    const win = (pattern: number[]) => earnedByWin({ levelId: 'table-flood', pattern, hintsUsed: true, guided: false });
    expect(win([5, 7, 11])).toEqual(['crowd']);
    expect(win([5, 7, 11, 11])).toEqual(['crowd']);
    expect(win([5, 7, 11, 13])).toEqual([]);
    expect(earnedByWin({ levelId: 'sandwich', pattern: [5, 7, 11], hintsUsed: true, guided: false })).toEqual([]);
  });

  it('awards Unassisted for a win without hints, but not for the guided tutorial', () => {
    expect(earnedByWin({ levelId: 'sandwich', hintsUsed: false, guided: false })).toEqual(['unassisted']);
    expect(earnedByWin({ levelId: 'sandwich', hintsUsed: true, guided: false })).toEqual([]);
    expect(earnedByWin({ levelId: 'first-hammer', hintsUsed: false, guided: true })).toEqual([]);
  });

  it('makes Collateral reachable: a sandbox preset passes ten flips in one run', () => {
    const many = SANDBOX_PRESETS.find((p) => p.id === 'many')!;
    const sim = new Simulation(many.config, many.defense);
    sim.runPattern(many.pattern, 640, (s) => s.stats.flips >= COLLATERAL_FLIPS);
    expect(sim.stats.flips).toBeGreaterThanOrEqual(COLLATERAL_FLIPS);
  });
});

describe('share text', () => {
  it('is spoiler free: stars as symbols, totals and the link, and no level names', () => {
    const progress = {
      'first-hammer': { completed: true, stars: 3 },
      sandwich: { completed: true, stars: 2 },
      'faster-refresh': { completed: true, stars: 1 },
      'the-wall': { completed: true, conceded: true },
      'hold-the-line': { completed: true, stars: 3 },
    };
    expect(shareText(progress)).toBe(
      [
        'Hammer Time',
        'Act 1  ★★★ ★★☆ ★☆☆ ☆☆☆ ☆☆☆ ☆☆☆ ✓',
        'Act 2  ★★★ ☆☆☆ ☆☆☆',
        '9 of 27 stars',
        'https://rarya02.github.io/hammer-time/',
      ].join('\n'),
    );
    const text = shareText(progress, 'Act 1 closed');
    expect(text.split('\n')[0]).toBe('Act 1 closed');
    for (const l of [...ATTACK_LEVELS, ...DEFEND_LEVELS]) {
      expect(text).not.toContain(l.title);
      expect(text.toLowerCase()).not.toContain(l.id);
    }
    for (const word of ['TRR', 'PARA', 'Graphene', 'Corvane', 'row']) expect(text).not.toContain(word);
    expect(text).not.toMatch(DASHES);
    expect(text.endsWith(SHARE_URL)).toBe(true);
  });

  it('shows an unsettled Wall as open, and counts only levels that can be won', () => {
    expect(shareText({}).split('\n')[1].endsWith('·')).toBe(true);
    expect(starTotals({})).toEqual({ got: 0, max: 27 });
    const all = three([...ATTACK_LEVELS.filter((l) => l.solution), ...DEFEND_LEVELS].map((l) => l.id));
    expect(starTotals(all)).toEqual({ got: 27, max: 27 });
    expect(shareText(all)).toContain('27 of 27 stars');
  });
});
