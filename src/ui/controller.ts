import { Simulation, type SimEvent } from '../sim';
import type { Target } from '../levels';
import { Effects } from './effects';

/** 'breached': the watched bit flipped. 'exhausted': the tick budget ran out first. */
export type Outcome = 'none' | 'breached' | 'exhausted';

export interface ControllerOptions {
  /** Stop with an 'exhausted' outcome after this many ticks. null runs forever. */
  budget: number | null;
  /** Stop with a 'breached' outcome once this cell flips. */
  target?: Target;
  /** Stop with a 'breached' outcome on any flip (defender mode). */
  stopOnAnyFlip?: boolean;
  /** Pattern is fixed (defender mode) and cannot be edited. */
  lockedPattern?: number[];
  maxPatternLength?: number;
}

const MAX_TICKS_PER_FRAME = 400;
const NOTIFY_MS = 90;

/**
 * Drives a Simulation in real time. Plain TypeScript so the canvas loop can
 * read it every frame without going through React. React subscribes for
 * lower frequency updates (stats, buttons).
 */
export class GameController {
  sim: Simulation;
  effects: Effects;
  pattern: number[];
  /** Index into pattern of the NEXT row to activate. */
  cursor = 0;
  running = false;
  /** Ticks per second. */
  speed = 12;
  outcome: Outcome = 'none';
  /** Latest message for screen readers. */
  announcement = '';
  /** Tick of the most recent workload activation per row, for the pattern bar. */
  lastActivatedRow: number | null = null;
  /**
   * The lock bit's remaining charge margin after every tick of this run
   * (1 untouched, 0 at the flip). Index 0 is before the first tick. Kept so
   * the oscilloscope can draw the whole run, including the refreshes that
   * wiped out progress.
   */
  trace: number[] = [1];

  private factory: () => Simulation;
  private opts: ControllerOptions;
  private acc = 0;
  private listeners = new Set<() => void>();
  private version = 0;
  private lastNotify = 0;
  private dirty = false;
  private outcomeListeners = new Set<(o: Outcome) => void>();
  private tickListeners = new Set<(events: readonly SimEvent[], quiet: boolean) => void>();

  constructor(factory: () => Simulation, opts: ControllerOptions) {
    this.factory = factory;
    this.opts = opts;
    this.sim = factory();
    this.effects = new Effects(this.sim.config.rows);
    this.pattern = opts.lockedPattern ? [...opts.lockedPattern] : [];
  }

  get budget(): number | null {
    return this.opts.budget;
  }

  get target(): Target | undefined {
    return this.opts.target;
  }

  get patternLocked(): boolean {
    return this.opts.lockedPattern !== undefined;
  }

  get maxPatternLength(): number {
    return this.opts.maxPatternLength ?? 16;
  }

  get finished(): boolean {
    return this.outcome !== 'none';
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = (): number => this.version;

  onOutcome(fn: (o: Outcome) => void): () => void {
    this.outcomeListeners.add(fn);
    return () => this.outcomeListeners.delete(fn);
  }

  /** Hear the sim events of every tick. `quiet` ticks come from Skip to end and should not animate. */
  onTickEvents(fn: (events: readonly SimEvent[], quiet: boolean) => void): () => void {
    this.tickListeners.add(fn);
    return () => this.tickListeners.delete(fn);
  }

  /** Share of the lock bit's charge margin that is left: 1 untouched, 0 once it has flipped. */
  lockFraction(): number {
    const target = this.opts.target;
    if (!target) return 1;
    const cell = this.sim.cell(target.row, target.col);
    if (cell.flipped) return 0;
    return Math.max(0, Math.min(1, 1 - (1 - cell.charge) / cell.threshold));
  }

  private notify(): void {
    this.version++;
    this.dirty = false;
    this.lastNotify = performance.now();
    for (const fn of this.listeners) fn();
  }

  /** Replace the simulation factory (defense or config changed) and reset. */
  rebuild(factory: () => Simulation, opts?: Partial<ControllerOptions>): void {
    this.factory = factory;
    if (opts) this.opts = { ...this.opts, ...opts };
    this.reset();
    this.announcement = '';
  }

  reset(): void {
    this.sim = this.factory();
    if (this.effects.rows !== this.sim.config.rows) this.effects = new Effects(this.sim.config.rows);
    else this.effects.clear();
    this.cursor = 0;
    this.acc = 0;
    this.running = false;
    this.outcome = 'none';
    this.lastActivatedRow = null;
    this.trace = [1];
    this.announcement = 'Reset.';
    this.notify();
  }

  // Pattern editing

  addRow(row: number): void {
    if (this.patternLocked || this.pattern.length >= this.maxPatternLength) return;
    this.pattern = [...this.pattern, row];
    this.announcement = `Added row ${row}. Pattern: ${this.pattern.join(', ')}.`;
    this.notify();
  }

  removeAt(index: number): void {
    if (this.patternLocked) return;
    this.pattern = this.pattern.filter((_, i) => i !== index);
    if (this.cursor >= this.pattern.length) this.cursor = 0;
    this.announcement = this.pattern.length ? `Pattern: ${this.pattern.join(', ')}.` : 'Pattern cleared.';
    this.notify();
  }

  removeLast(): void {
    if (this.pattern.length) this.removeAt(this.pattern.length - 1);
  }

  clearPattern(): void {
    if (this.patternLocked) return;
    this.pattern = [];
    this.cursor = 0;
    this.running = false;
    this.announcement = 'Pattern cleared.';
    this.notify();
  }

  setPattern(pattern: number[]): void {
    this.pattern = pattern.slice(0, this.maxPatternLength);
    this.cursor = 0;
    this.notify();
  }

  // Playback

  get canRun(): boolean {
    return this.pattern.length > 0 && !this.finished;
  }

  play(): void {
    if (!this.canRun) return;
    this.running = true;
    this.announcement = 'Running.';
    this.notify();
  }

  pause(): void {
    if (!this.running) return;
    this.running = false;
    this.announcement = `Paused at tick ${this.sim.currentTick}.`;
    this.notify();
  }

  toggle(): void {
    if (this.running) this.pause();
    else this.play();
  }

  setSpeed(ticksPerSecond: number): void {
    this.speed = ticksPerSecond;
    this.notify();
  }

  stepOnce(now = performance.now()): void {
    if (!this.canRun) return;
    this.running = false;
    this.tick(now);
    this.notify();
  }

  /** Run the remaining budget instantly (or 10 windows in free play). */
  skipToEnd(now = performance.now()): void {
    if (!this.canRun) return;
    const limit = this.opts.budget ?? this.sim.currentTick + this.sim.config.refreshInterval * 10;
    while (!this.finished && this.sim.currentTick < limit) this.tick(now, true);
    this.running = false;
    this.notify();
  }

  /** Called by the animation loop every frame. */
  frame(dtMs: number, now: number): void {
    this.effects.decay(dtMs, now);
    if (!this.running) return;
    this.acc += (dtMs / 1000) * this.speed;
    let n = 0;
    while (this.acc >= 1 && this.running && n < MAX_TICKS_PER_FRAME) {
      this.acc -= 1;
      this.tick(now);
      n++;
    }
    if (n === MAX_TICKS_PER_FRAME) this.acc = 0;
    if (this.dirty && (now - this.lastNotify > NOTIFY_MS || !this.running)) this.notify();
  }

  private tick(now: number, quiet = false): void {
    if (this.finished || this.pattern.length === 0) return;
    const row = this.pattern[this.cursor % this.pattern.length];
    this.cursor = (this.cursor + 1) % this.pattern.length;
    this.lastActivatedRow = row;
    const events = this.sim.step(row);
    if (!quiet) this.effects.ingest(events, now);
    this.trace.push(this.lockFraction());
    for (const fn of this.tickListeners) fn(events, quiet);
    this.dirty = true;
    this.handleEvents(events, now);
  }

  private handleEvents(events: readonly SimEvent[], now: number): void {
    const target = this.opts.target;
    for (const e of events) {
      if (e.type !== 'flip') continue;
      const hitTarget = target && e.row === target.row && e.col === target.col;
      if (hitTarget || this.opts.stopOnAnyFlip) {
        this.finish('breached');
        this.effects.flashes.push({ row: e.row, col: e.col, t0: now });
        this.announcement = `${hitTarget ? 'Target bit' : 'Bit'} at row ${e.row}, column ${e.col} flipped on tick ${e.tick}.`;
        return;
      }
      this.announcement = `Bit flipped at row ${e.row}, column ${e.col} on tick ${e.tick}.`;
    }
    const budget = this.opts.budget;
    if (budget !== null && this.sim.currentTick >= budget && !this.finished) {
      this.finish('exhausted');
      this.announcement = `Out of budget after ${budget} ticks.`;
    }
  }

  private finish(outcome: Outcome): void {
    this.outcome = outcome;
    this.running = false;
    this.dirty = true;
    for (const fn of this.outcomeListeners) fn(outcome);
  }
}
