import type { Defense, DefenseContext, DefenseInternals, RefreshOrder } from '../types';
import { CountingDefense, NOTHING } from './base';

/**
 * Increased refresh rate: adds (multiplier - 1) extra full refreshes inside
 * every regular window, evenly spaced. Simple and blunt: it shrinks the
 * attacker's activation budget for everyone at a large fixed cost.
 */
export class RefreshRateDefense extends CountingDefense implements Defense {
  readonly id = 'refreshRate' as const;
  readonly multiplier: number;
  private extra = 0;
  private lastCtx: DefenseContext | null = null;

  constructor(multiplier: number) {
    super();
    this.multiplier = Math.max(1, Math.floor(multiplier));
  }

  /** Window offsets (1..interval-1) at which an extra refresh happens. */
  boundaries(interval: number): number[] {
    const out: number[] = [];
    for (let j = 1; j < this.multiplier; j++) {
      const b = Math.round((j * interval) / this.multiplier);
      if (b > 0 && b < interval && !out.includes(b)) out.push(b);
    }
    return out;
  }

  onActivate(): RefreshOrder {
    return NOTHING;
  }

  onTick(ctx: DefenseContext): RefreshOrder {
    this.lastCtx = ctx;
    if (this.boundaries(ctx.refreshInterval).includes(ctx.windowTick)) {
      this.extra++;
      return this.orderAll(ctx);
    }
    return NOTHING;
  }

  onWindowRefresh(): void {}

  inspect(): DefenseInternals {
    let nextExtraIn: number | null = null;
    const ctx = this.lastCtx;
    if (ctx) {
      const next = this.boundaries(ctx.refreshInterval).find((b) => b > ctx.windowTick);
      if (next !== undefined) nextExtraIn = next - ctx.windowTick;
    } else if (this.multiplier > 1) {
      nextExtraIn = null;
    }
    return {
      id: 'refreshRate',
      multiplier: this.multiplier,
      nextExtraIn,
      extraRefreshes: this.extra,
    };
  }
}
