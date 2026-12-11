import { resolveConfig } from './config';
import { createDefense } from './defenses';
import { Memory } from './memory';
import { Rng, deriveSeed } from './rng';
import type {
  CellView,
  Defense,
  DefenseContext,
  DefenseSpec,
  RefreshOrder,
  SimConfig,
  SimConfigInput,
  SimEvent,
  SimStats,
} from './types';

/**
 * Tick based Rowhammer simulation.
 *
 * One tick = at most one workload activation. Per tick, in order:
 *   1. The workload row (if any) is activated: its own charge is restored and
 *      its neighbors are disturbed.
 *   2. The defense sees the activation and may order targeted refreshes.
 *   3. The defense gets a time based hook (onTick).
 *   4. Every refreshInterval ticks, a regular refresh restores all rows and
 *      the defense resets its per window state.
 */
export class Simulation {
  readonly config: SimConfig;
  readonly memory: Memory;
  readonly defense: Defense;
  private readonly defenseRng: Rng;
  private readonly lastActivated: Float64Array;
  private tick = 0;
  private activations = 0;
  private flips = 0;
  private defensiveRefreshes = 0;
  private events: SimEvent[] = [];

  constructor(config: SimConfigInput | SimConfig = {}, defense: Defense | DefenseSpec = { id: 'none' }) {
    this.config = resolveConfig(config);
    this.memory = new Memory(this.config);
    this.defense = 'onActivate' in defense ? defense : createDefense(defense);
    this.defenseRng = new Rng(deriveSeed(this.config.seed, 1));
    this.lastActivated = new Float64Array(this.config.rows).fill(-Infinity);
  }

  get currentTick(): number {
    return this.tick;
  }

  /** Ticks left until the next regular refresh (1 means it happens next tick). */
  get ticksUntilRefresh(): number {
    return this.config.refreshInterval - (this.tick % this.config.refreshInterval);
  }

  get stats(): SimStats {
    return {
      ticks: this.tick,
      activations: this.activations,
      flips: this.flips,
      defensiveRefreshes: this.defensiveRefreshes,
      overheadPct: this.defense.getOverhead(this.activations).pct,
    };
  }

  cell(row: number, col: number): CellView {
    return this.memory.cell(row, col);
  }

  isFlipped(row: number, col: number): boolean {
    return this.memory.flipped[this.memory.index(row, col)] === 1;
  }

  lastActivation(row: number): number {
    return this.lastActivated[row];
  }

  private context(): DefenseContext {
    return {
      tick: this.tick,
      rows: this.config.rows,
      refreshInterval: this.config.refreshInterval,
      windowTick: this.tick % this.config.refreshInterval,
      rng: this.defenseRng,
    };
  }

  /** Advance one tick. Pass null for an idle tick. Returns the events of this tick. */
  step(row: number | null): SimEvent[] {
    this.tick++;
    this.events = [];
    if (row !== null && this.memory.inRange(row)) {
      this.events.push({ type: 'activate', tick: this.tick, row });
      this.activate(row);
      this.activations++;
      this.applyRefresh(this.defense.onActivate(row, this.context()));
    }
    this.applyRefresh(this.defense.onTick(this.context()));
    if (this.tick % this.config.refreshInterval === 0) {
      this.memory.restoreAll();
      this.defense.onWindowRefresh();
      this.events.push({ type: 'fullRefresh', tick: this.tick, cause: 'window' });
    }
    return this.events;
  }

  /**
   * Run a looped pattern for up to `ticks` ticks, starting at pattern index 0.
   * Stops early if `until` returns true. Returns the number of ticks run.
   */
  runPattern(pattern: readonly number[], ticks: number, until?: (sim: Simulation) => boolean): number {
    for (let i = 0; i < ticks; i++) {
      this.step(pattern.length > 0 ? pattern[i % pattern.length] : null);
      if (until?.(this)) return i + 1;
    }
    return ticks;
  }

  /** An activation: restore the row, then disturb its neighbors. */
  private activate(row: number): void {
    const { d1, d2, doubleSidedBoost, pairWindow } = this.config.disturbance;
    this.lastActivated[row] = this.tick;
    this.memory.restoreRow(row);
    for (const dir of [-1, 1]) {
      const victim = row + dir;
      if (!this.memory.inRange(victim)) continue;
      const otherSide = victim + dir;
      const boosted =
        this.memory.inRange(otherSide) && this.tick - this.lastActivated[otherSide] <= pairWindow;
      this.disturb(victim, d1 * (boosted ? doubleSidedBoost : 1));
    }
    if (d2 > 0) {
      this.disturb(row - 2, d2);
      this.disturb(row + 2, d2);
    }
  }

  private disturb(row: number, amount: number): void {
    for (const f of this.memory.disturbRow(row, amount)) {
      this.flips++;
      this.events.push({ type: 'flip', tick: this.tick, row: f.row, col: f.col });
    }
  }

  private applyRefresh(order: RefreshOrder): void {
    if (order === 'all') {
      this.defensiveRefreshes += this.config.rows;
      this.memory.restoreAll();
      this.events.push({ type: 'fullRefresh', tick: this.tick, cause: 'defense' });
      return;
    }
    for (const row of order) {
      if (!this.memory.inRange(row)) continue;
      this.defensiveRefreshes++;
      this.events.push({ type: 'defenseRefresh', tick: this.tick, row });
      if (this.config.refreshDisturbs) this.activate(row);
      else this.memory.restoreRow(row);
    }
  }
}
