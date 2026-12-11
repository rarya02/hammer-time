import type { Defense, DefenseContext, DefenseInternals, RefreshOrder, TrrEntry } from '../types';
import { CountingDefense, NOTHING } from './base';

/**
 * Target Row Refresh, simplified. A small table of `tableSize` counters
 * tracks recently activated rows. When a tracked row's count reaches
 * `threshold`, its neighbors are refreshed and its count resets to 0.
 *
 * Eviction: when the table is full and an untracked row is activated, the
 * entry with the lowest count is evicted. Ties go to the OLDEST entry, meaning
 * the one with the earliest insertedAt tick. The new row enters with count 1.
 *
 * The table resets at every regular refresh. Rows refreshed by TRR itself are
 * not counted, which is the blind spot Half-Double exploits.
 *
 * Weakness (TRRespass 2020): cycle through more distinct rows than the table
 * holds and every row is evicted before it reaches the threshold.
 */
export class TrrDefense extends CountingDefense implements Defense {
  readonly id = 'trr' as const;
  readonly tableSize: number;
  readonly threshold: number;
  private entries: TrrEntry[] = [];
  private lastEvicted: number | null = null;
  private triggers = 0;

  constructor(tableSize: number, threshold: number) {
    super();
    this.tableSize = Math.max(1, Math.floor(tableSize));
    this.threshold = Math.max(1, Math.floor(threshold));
  }

  /** Index of the entry to evict: lowest count, oldest insertedAt on ties. */
  static victimIndex(entries: readonly TrrEntry[]): number {
    let best = 0;
    for (let i = 1; i < entries.length; i++) {
      const e = entries[i];
      const b = entries[best];
      if (e.count < b.count || (e.count === b.count && e.insertedAt < b.insertedAt)) best = i;
    }
    return best;
  }

  onActivate(row: number, ctx: DefenseContext): RefreshOrder {
    let entry = this.entries.find((e) => e.row === row);
    if (entry) {
      entry.count++;
    } else {
      entry = { row, count: 1, insertedAt: ctx.tick };
      if (this.entries.length < this.tableSize) {
        this.entries.push(entry);
      } else {
        const i = TrrDefense.victimIndex(this.entries);
        this.lastEvicted = this.entries[i].row;
        this.entries[i] = entry;
      }
    }
    if (entry.count >= this.threshold) {
      entry.count = 0;
      this.triggers++;
      return this.order([row - 1, row + 1], ctx);
    }
    return NOTHING;
  }

  onTick(): RefreshOrder {
    return NOTHING;
  }

  onWindowRefresh(): void {
    this.entries = [];
    this.lastEvicted = null;
  }

  inspect(): DefenseInternals {
    return {
      id: 'trr',
      tableSize: this.tableSize,
      threshold: this.threshold,
      entries: this.entries.map((e) => ({ ...e })),
      lastEvicted: this.lastEvicted,
      triggers: this.triggers,
    };
  }
}
