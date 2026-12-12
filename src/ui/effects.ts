import type { SimEvent } from '../sim';

export type SweepKind = 'defense' | 'window' | 'extra';

export interface Sweep {
  row: number;
  t0: number;
  kind: SweepKind;
}

export interface Flash {
  row: number;
  col: number;
  t0: number;
}

export const SWEEP_MS = 380;
export const FLASH_MS = 900;
const PULSE_DECAY_MS = 160;

/** Short lived visual state derived from sim events. Owned by the canvas loop, never by React. */
export class Effects {
  pulse: Float32Array;
  sweeps: Sweep[] = [];
  flashes: Flash[] = [];
  /** Time of the last regular refresh, for a whole grid shimmer. */
  windowFlashAt = -Infinity;

  constructor(readonly rows: number) {
    this.pulse = new Float32Array(rows);
  }

  ingest(events: readonly SimEvent[], now: number): void {
    for (const e of events) {
      switch (e.type) {
        case 'activate':
          this.pulse[e.row] = 1;
          break;
        case 'defenseRefresh':
          this.sweeps.push({ row: e.row, t0: now, kind: 'defense' });
          break;
        case 'fullRefresh':
          if (e.cause === 'window') this.windowFlashAt = now;
          for (let r = 0; r < this.rows; r++) {
            this.sweeps.push({ row: r, t0: now, kind: e.cause === 'window' ? 'window' : 'extra' });
          }
          break;
        case 'flip':
          this.flashes.push({ row: e.row, col: e.col, t0: now });
          break;
      }
    }
    // Keep memory bounded when running very fast.
    if (this.sweeps.length > 400) this.sweeps.splice(0, this.sweeps.length - 400);
  }

  decay(dtMs: number, now: number): void {
    const k = Math.exp(-dtMs / PULSE_DECAY_MS);
    for (let r = 0; r < this.rows; r++) this.pulse[r] *= k;
    this.sweeps = this.sweeps.filter((s) => now - s.t0 < SWEEP_MS);
    this.flashes = this.flashes.filter((f) => now - f.t0 < FLASH_MS);
  }

  clear(): void {
    this.pulse.fill(0);
    this.sweeps = [];
    this.flashes = [];
    this.windowFlashAt = -Infinity;
  }
}
