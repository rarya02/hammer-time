import { describe, expect, it } from 'vitest';
import { Simulation, resolveConfig } from '../sim';
import { ATTACK_LEVELS, DEFEND_LEVELS, type AttackLevel } from './index';

function runAttack(level: AttackLevel, pattern: number[]) {
  const sim = new Simulation(level.sim, level.defense);
  const { row, col } = level.target;
  const ticks = sim.runPattern(pattern, level.tickBudget, (s) => s.isFlipped(row, col));
  return { won: sim.isFlipped(row, col), ticks, sim };
}

describe('level data is well formed', () => {
  const all = [...ATTACK_LEVELS, ...DEFEND_LEVELS];

  it('has unique ids', () => {
    expect(new Set(all.map((l) => l.id)).size).toBe(all.length);
  });

  it('has 7 attack levels and 3 defend levels', () => {
    expect(ATTACK_LEVELS).toHaveLength(7);
    expect(DEFEND_LEVELS).toHaveLength(3);
  });

  for (const level of ATTACK_LEVELS) {
    it(`${level.id}: patterns only use attacker rows and fit the length limit`, () => {
      expect(level.attackerRows).not.toContain(level.target.row);
      for (const p of [...(level.solution ? [level.solution] : []), ...level.traps]) {
        expect(p.length).toBeGreaterThan(0);
        expect(p.length).toBeLessThanOrEqual(level.maxPatternLength);
        for (const r of p) expect(level.attackerRows).toContain(r);
      }
    });
  }
});

describe('every attack level is solvable with its known pattern', () => {
  for (const level of ATTACK_LEVELS.filter((l) => l.solution)) {
    it(`${level.id}: ${JSON.stringify(level.solution)} flips the target within ${level.tickBudget} ticks`, () => {
      const { won, ticks } = runAttack(level, level.solution!);
      expect(won).toBe(true);
      expect(ticks).toBeLessThanOrEqual(level.tickBudget);
    });
  }
});

describe('the obvious wrong patterns fail', () => {
  for (const level of ATTACK_LEVELS) {
    for (const trap of level.traps) {
      it(`${level.id}: ${JSON.stringify(trap)} does not flip the target`, () => {
        expect(runAttack(level, trap).won).toBe(false);
      });
    }
  }
});

describe('pairWindow', () => {
  it('is longer than the longest winning pattern in every level', () => {
    const longest = Math.max(...ATTACK_LEVELS.map((l) => l.solution?.length ?? 0));
    for (const level of [...ATTACK_LEVELS, ...DEFEND_LEVELS]) {
      const { pairWindow } = resolveConfig(level.sim).disturbance;
      expect(pairWindow).toBeGreaterThan(longest);
    }
  });

  it('keeps the double-sided boost alive through the Table Flood decoy', () => {
    const level = ATTACK_LEVELS.find((l) => l.id === 'table-flood')!;
    const { d1, doubleSidedBoost } = resolveConfig(level.sim).disturbance;
    const sim = new Simulation({ ...level.sim, overrides: [] }, level.defense);
    sim.runPattern(level.solution!, 30); // 20 hits on row 6, only the first is unboosted
    const loss = 1 - sim.cell(6, 0).charge;
    expect(loss).toBeCloseTo(d1 + 19 * d1 * doubleSidedBoost);
  });
});

describe('defender levels', () => {
  for (const level of DEFEND_LEVELS) {
    it(`${level.id}: the reference defense holds with overhead at or below par`, () => {
      const sim = new Simulation(level.sim, level.reference);
      sim.runPattern(level.attackPattern, level.tickBudget);
      expect(sim.stats.flips).toBe(0);
      expect(sim.stats.overheadPct).toBeLessThanOrEqual(level.par);
    });

    it(`${level.id}: the attack succeeds without a defense`, () => {
      const sim = new Simulation(level.sim, { id: 'none' });
      sim.runPattern(level.attackPattern, level.tickBudget);
      expect(sim.isFlipped(level.target.row, level.target.col)).toBe(true);
    });

    for (const spec of level.failing) {
      it(`${level.id}: ${JSON.stringify(spec)} lets a bit flip`, () => {
        const sim = new Simulation(level.sim, spec);
        sim.runPattern(level.attackPattern, level.tickBudget);
        expect(sim.stats.flips).toBeGreaterThan(0);
      });
    }
  }
});
