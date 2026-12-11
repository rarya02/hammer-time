import { Rng, deriveSeed } from './rng';
import type { Bit, CellView, SimConfig } from './types';

/** Tolerance for floating point threshold comparisons. */
export const EPSILON = 1e-9;

export interface FlipRecord {
  row: number;
  col: number;
}

/**
 * The DRAM array. Stores bits, charge and per cell thresholds in flat typed
 * arrays so the UI can redraw every cell every frame cheaply.
 *
 * Charge model: every cell starts at charge 1. Disturbance subtracts charge.
 * A cell flips once its loss (1 - charge) reaches its threshold. A flip is
 * permanent: refresh restores charge, but it rewrites the now wrong value.
 */
export class Memory {
  readonly rows: number;
  readonly cols: number;
  readonly bits: Uint8Array;
  readonly charge: Float64Array;
  readonly threshold: Float64Array;
  readonly flipped: Uint8Array;

  constructor(config: SimConfig) {
    this.rows = config.rows;
    this.cols = config.cols;
    const n = this.rows * this.cols;
    this.bits = new Uint8Array(n);
    this.charge = new Float64Array(n).fill(1);
    this.threshold = new Float64Array(n);
    this.flipped = new Uint8Array(n);

    const rng = new Rng(deriveSeed(config.seed, 0));
    const t = config.thresholds;
    for (let i = 0; i < n; i++) {
      this.bits[i] = rng.next() < 0.5 ? 0 : 1;
      const weak = rng.next() < t.weakFraction;
      this.threshold[i] = weak ? rng.range(t.weakMin, t.weakMax) : rng.range(t.min, t.max);
    }
    for (const o of config.overrides) {
      if (!this.inRange(o.row) || o.col < 0 || o.col >= this.cols) continue;
      const i = this.index(o.row, o.col);
      if (o.threshold !== undefined) this.threshold[i] = o.threshold;
      if (o.bit !== undefined) this.bits[i] = o.bit;
    }
  }

  inRange(row: number): boolean {
    return row >= 0 && row < this.rows;
  }

  index(row: number, col: number): number {
    return row * this.cols + col;
  }

  cell(row: number, col: number): CellView {
    const i = this.index(row, col);
    return {
      bit: this.bits[i] as Bit,
      charge: this.charge[i],
      threshold: this.threshold[i],
      flipped: this.flipped[i] === 1,
    };
  }

  /** Restore full charge to every intact cell in a row. Flipped cells stay flipped. */
  restoreRow(row: number): void {
    const start = row * this.cols;
    for (let c = 0; c < this.cols; c++) {
      if (this.flipped[start + c] === 0) this.charge[start + c] = 1;
    }
  }

  restoreAll(): void {
    for (let r = 0; r < this.rows; r++) this.restoreRow(r);
  }

  /** Drain `amount` from every intact cell in a row. Returns the cells that flipped. */
  disturbRow(row: number, amount: number): FlipRecord[] {
    const flips: FlipRecord[] = [];
    if (amount <= 0 || !this.inRange(row)) return flips;
    const start = row * this.cols;
    for (let c = 0; c < this.cols; c++) {
      const i = start + c;
      if (this.flipped[i] === 1) continue;
      const charge = Math.max(0, this.charge[i] - amount);
      this.charge[i] = charge;
      if (1 - charge >= this.threshold[i] - EPSILON) {
        this.flipped[i] = 1;
        this.bits[i] = this.bits[i] === 1 ? 0 : 1;
        this.charge[i] = 0;
        flips.push({ row, col: c });
      }
    }
    return flips;
  }

  /** Largest charge loss among intact cells. Used by tests to check bounds. */
  maxLoss(): number {
    let worst = 0;
    for (let i = 0; i < this.charge.length; i++) {
      if (this.flipped[i] === 0) worst = Math.max(worst, 1 - this.charge[i]);
    }
    return worst;
  }

  /** Smallest threshold among intact cells. */
  minThreshold(): number {
    let min = Infinity;
    for (let i = 0; i < this.threshold.length; i++) {
      if (this.flipped[i] === 0) min = Math.min(min, this.threshold[i]);
    }
    return min;
  }
}
