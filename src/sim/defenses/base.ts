import type { DefenseContext, OverheadReport, RefreshOrder } from '../types';

/** Shared bookkeeping: counts every row refresh a defense orders. */
export abstract class CountingDefense {
  protected issued = 0;

  protected order(rows: number[], ctx: DefenseContext): number[] {
    const valid = rows.filter((r) => r >= 0 && r < ctx.rows);
    this.issued += valid.length;
    return valid;
  }

  protected orderAll(ctx: DefenseContext): RefreshOrder {
    this.issued += ctx.rows;
    return 'all';
  }

  getOverhead(activations: number): OverheadReport {
    return {
      rowRefreshes: this.issued,
      pct: activations > 0 ? (this.issued / activations) * 100 : 0,
    };
  }
}

export const NOTHING: RefreshOrder = [];

/** Rows within `radius` of `row`, nearest first: r-1, r+1, r-2, r+2, ... */
export function neighborsByDistance(row: number, radius: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= radius; d++) out.push(row - d, row + d);
  return out;
}
