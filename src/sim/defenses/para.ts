import type { Defense, DefenseContext, DefenseInternals, ParaRoll, RefreshOrder } from '../types';
import { CountingDefense, NOTHING } from './base';

const ROLL_HISTORY = 12;

/**
 * PARA (Probabilistic Adjacent Row Activation, Kim et al. 2014): on every
 * activation, with probability p, refresh both neighbors of the activated
 * row. Stateless, so decoys do not fool it, but low p leaves room for lucky
 * streaks.
 */
export class ParaDefense extends CountingDefense implements Defense {
  readonly id = 'para' as const;
  readonly p: number;
  private rolls: ParaRoll[] = [];
  private hits = 0;

  constructor(p: number) {
    super();
    this.p = Math.min(1, Math.max(0, p));
  }

  onActivate(row: number, ctx: DefenseContext): RefreshOrder {
    const roll = ctx.rng.next();
    const refreshed = roll < this.p;
    this.rolls.push({ tick: ctx.tick, row, roll, refreshed });
    if (this.rolls.length > ROLL_HISTORY) this.rolls.shift();
    if (!refreshed) return NOTHING;
    this.hits++;
    return this.order([row - 1, row + 1], ctx);
  }

  onTick(): RefreshOrder {
    return NOTHING;
  }

  onWindowRefresh(): void {}

  inspect(): DefenseInternals {
    return { id: 'para', p: this.p, rolls: [...this.rolls], hits: this.hits };
  }
}
