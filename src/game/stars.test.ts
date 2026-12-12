import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS } from '../levels';
import { Simulation } from '../sim';
import { PAR_SLACK, attackPar, attackStars } from './stars';

const first = ATTACK_LEVELS[0];

function ticksToFlip(pattern: number[]): number | null {
  const sim = new Simulation(first.sim, first.defense);
  const { row, col } = first.target;
  const used = sim.runPattern(pattern, first.tickBudget, (s) => s.isFlipped(row, col));
  return sim.isFlipped(row, col) ? used : null;
}

describe('attack stars, contract 1', () => {
  it('takes par from the known solution, with slack on the ticks', () => {
    const solved = ticksToFlip(first.solution!)!;
    expect(attackPar(first)).toEqual({ ticks: Math.ceil(solved * (1 + PAR_SLACK)), length: first.solution!.length });
  });

  it('gives the known solution three stars', () => {
    const b = attackStars(first, ticksToFlip(first.solution!)!, first.solution!.length);
    expect(b).toMatchObject({ stars: 3, inTime: true, short: true });
  });

  it('gives a win that wastes ticks and steps one star', () => {
    // Row 10 does nothing for the lock bit: every fourth strike is wasted, and it only just beats the refresh.
    const wasteful = [5, 5, 5, 10];
    const ticks = ticksToFlip(wasteful);
    expect(ticks).not.toBeNull();
    expect(attackStars(first, ticks!, wasteful.length)).toMatchObject({ stars: 1, inTime: false, short: false });
  });

  it('has no par for a contract that cannot be won', () => {
    const wall = ATTACK_LEVELS.find((l) => l.id === 'the-wall')!;
    expect(attackPar(wall)).toBeNull();
  });
});
