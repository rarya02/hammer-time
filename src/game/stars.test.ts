import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS } from '../levels';
import { Simulation } from '../sim';
import { PAR_SLACK, attackPar, attackStars, equivalentPatterns, luckDecidesTicks, reliability } from './stars';

const SOLVABLE = ATTACK_LEVELS.filter((l) => l.solution);
const byId = (id: string) => ATTACK_LEVELS.find((l) => l.id === id)!;

function ticksToFlip(level: (typeof ATTACK_LEVELS)[number], pattern: number[]): number | null {
  const sim = new Simulation(level.sim, level.defense);
  const { row, col } = level.target;
  const used = sim.runPattern(pattern, level.tickBudget, (s) => s.isFlipped(row, col));
  return sim.isFlipped(row, col) ? used : null;
}

describe('attack stars', () => {
  it('takes par from the known solution, with slack on the ticks', () => {
    for (const level of SOLVABLE) {
      const solved = ticksToFlip(level, level.solution!)!;
      expect(attackPar(level), level.id).toEqual({ ticks: Math.ceil(solved * (1 + PAR_SLACK)), length: level.solution!.length });
    }
  });

  it('gives every known solution three stars, so three stars is achievable on every contract that can be won', () => {
    for (const level of SOLVABLE) {
      const b = attackStars(level, ticksToFlip(level, level.solution!)!, level.solution!);
      expect(b.stars, level.id).toBe(3);
      expect(b.stars, level.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives the mirrored and rotated versions of every known solution three stars too', () => {
    for (const level of SOLVABLE) {
      const variants = equivalentPatterns(level, level.solution!);
      // The solution itself is always among them, and longer loops have several orderings.
      expect(variants.map((v) => v.join(','))).toContain(level.solution!.join(','));
      if (level.solution!.length > 1) expect(variants.length, level.id).toBeGreaterThan(1);
      for (const pattern of variants) {
        const ticks = ticksToFlip(level, pattern);
        expect(ticks, `${level.id} [${pattern}]`).not.toBeNull();
        expect(attackStars(level, ticks!, pattern).stars, `${level.id} [${pattern}]`).toBe(3);
      }
    }
  });

  it('builds the equivalent patterns from rotations, the reverse and the mirror image', () => {
    const flood = byId('table-flood');
    const keys = equivalentPatterns(flood, [5, 7, 11]).map((p) => p.join(',')).sort();
    // Row 1 mirrors row 11 but is not an attacker row here, so the mirror image is left out.
    expect(keys).toEqual(['11,5,7', '11,7,5', '5,11,7', '5,7,11', '7,11,5', '7,5,11']);
    const half = byId('half-double');
    expect(equivalentPatterns(half, [4, 8]).map((p) => p.join(',')).sort()).toEqual(['4,8', '8,4']);
  });

  it('marks down a win that wastes ticks and steps', () => {
    const first = byId('first-hammer');
    // Row 10 does nothing for the lock bit: every fourth strike is wasted, and it only just beats the refresh.
    const wasteful = [5, 5, 5, 10];
    const ticks = ticksToFlip(first, wasteful);
    expect(ticks).not.toBeNull();
    const b = attackStars(first, ticks!, wasteful);
    expect(b.stars).toBe(1);
    expect(b.criteria.map((c) => c.got)).toEqual([true, false, false]);
  });

  it('has no par for a contract that cannot be won', () => {
    expect(attackPar(byId('the-wall'))).toBeNull();
  });
});

describe('Lucky Streak: a star that does not depend on luck', () => {
  const lucky = byId('lucky-streak');

  it('is the only attack contract where chance decides the tick count', () => {
    expect(ATTACK_LEVELS.filter(luckDecidesTicks).map((l) => l.id)).toEqual(['lucky-streak']);
  });

  it('never looks at the tick count', () => {
    const fast = attackStars(lucky, 1, lucky.solution!);
    const slow = attackStars(lucky, lucky.tickBudget, lucky.solution!);
    expect(fast.stars).toBe(3);
    expect(slow.stars).toBe(3);
    expect(slow.criteria[1].label).toBe('Not luck: flips on 20 of 20 coin sequences');
  });

  it('rewards a pattern that wins on every coin sequence and not one that needs a kind coin', () => {
    expect(reliability(lucky, [5, 7])).toEqual({ wins: 20, of: 20 });
    expect(reliability(lucky, [7, 5])).toEqual({ wins: 20, of: 20 });
    // A decoy row wins on the level's own coin sequence, but not on all of them.
    const decoy = [5, 7, 10];
    expect(ticksToFlip(lucky, decoy)).not.toBeNull();
    const r = reliability(lucky, decoy);
    expect(r.wins).toBeLessThan(r.of);
    expect(attackStars(lucky, 229, decoy).criteria.map((c) => c.got)).toEqual([true, false, false]);
  });

  it('still asks for a short pattern for the third star', () => {
    const doubled = [5, 7, 5, 7];
    expect(attackStars(lucky, 110, doubled).criteria.map((c) => c.got)).toEqual([true, true, false]);
  });
});
