import type { Rng } from './rng';

export type Bit = 0 | 1;

/** Read-only view of a single DRAM cell. */
export interface CellView {
  bit: Bit;
  /** 1 means fully charged and healthy, lower means it has leaked. */
  charge: number;
  /** Charge loss (1 - charge) at which this cell flips. Lower is more fragile. */
  threshold: number;
  flipped: boolean;
}

export interface DisturbanceConfig {
  /** Charge lost by each cell of a row when an adjacent row is activated. */
  d1: number;
  /** Charge lost when a row two away is activated. 0 disables the effect. */
  d2: number;
  /** Multiplier on d1 when the victim's other neighbor was activated recently. */
  doubleSidedBoost: number;
  /** How many ticks back counts as "recently" for the double-sided boost. */
  pairWindow: number;
}

export interface ThresholdConfig {
  /** Range for ordinary cells. */
  min: number;
  max: number;
  /** Fraction of cells drawn from the weak range instead. */
  weakFraction: number;
  weakMin: number;
  weakMax: number;
}

export interface CellOverride {
  row: number;
  col: number;
  threshold?: number;
  bit?: Bit;
}

export interface SimConfig {
  rows: number;
  cols: number;
  seed: number;
  /** Ticks between regular refreshes. Every refresh restores all charge. */
  refreshInterval: number;
  disturbance: DisturbanceConfig;
  thresholds: ThresholdConfig;
  overrides: CellOverride[];
  /**
   * When true, a defensive refresh of a row is itself an activation and
   * disturbs that row's neighbors. Real DRAM works this way, and it is what
   * Half-Double exploits.
   */
  refreshDisturbs: boolean;
}

export type SimConfigInput = Partial<Omit<SimConfig, 'disturbance' | 'thresholds'>> & {
  disturbance?: Partial<DisturbanceConfig>;
  thresholds?: Partial<ThresholdConfig>;
};

export interface DefenseContext {
  /** Current tick, starting at 1 for the first step. */
  tick: number;
  rows: number;
  refreshInterval: number;
  /** tick modulo refreshInterval. 0 means a regular refresh happens this tick. */
  windowTick: number;
  rng: Rng;
}

/** A list of rows to refresh with disturbance semantics, or 'all' for a regular style full refresh. */
export type RefreshOrder = readonly number[] | 'all';

export type DefenseId = 'none' | 'refreshRate' | 'para' | 'trr' | 'graphene';

export type DefenseSpec =
  | { id: 'none' }
  | { id: 'refreshRate'; multiplier: number }
  | { id: 'para'; p: number }
  | { id: 'trr'; tableSize: number; threshold: number }
  | { id: 'graphene'; counters: number; threshold: number; radius: number };

export interface OverheadReport {
  /** Row refreshes issued by the defense. */
  rowRefreshes: number;
  /** rowRefreshes / workload activations, as a percentage. */
  pct: number;
}

export interface TrrEntry {
  row: number;
  count: number;
  /** Tick at which the entry was inserted. Used for the eviction tie-break. */
  insertedAt: number;
}

export interface GrapheneEntry {
  row: number;
  count: number;
}

export interface ParaRoll {
  tick: number;
  row: number;
  roll: number;
  refreshed: boolean;
}

export type DefenseInternals =
  | { id: 'none' }
  | { id: 'refreshRate'; multiplier: number; nextExtraIn: number | null; extraRefreshes: number }
  | { id: 'para'; p: number; rolls: ParaRoll[]; hits: number }
  | {
      id: 'trr';
      tableSize: number;
      threshold: number;
      entries: TrrEntry[];
      lastEvicted: number | null;
      triggers: number;
    }
  | {
      id: 'graphene';
      counters: number;
      threshold: number;
      radius: number;
      entries: GrapheneEntry[];
      spillover: number;
      triggers: number;
    };

export interface Defense {
  readonly id: DefenseId;
  /** Called after each workload activation. Returns rows to refresh now. */
  onActivate(row: number, ctx: DefenseContext): RefreshOrder;
  /** Called once per tick after any activation. Returns time based refreshes. */
  onTick(ctx: DefenseContext): RefreshOrder;
  /** Called when the regular refresh window closes. Defenses reset per window state here. */
  onWindowRefresh(): void;
  getOverhead(activations: number): OverheadReport;
  /** Snapshot of internal state for the UI. */
  inspect(): DefenseInternals;
}

export type RefreshCause = 'defense' | 'window';

export type SimEvent =
  | { type: 'activate'; tick: number; row: number }
  | { type: 'flip'; tick: number; row: number; col: number }
  | { type: 'defenseRefresh'; tick: number; row: number }
  | { type: 'fullRefresh'; tick: number; cause: RefreshCause };

export interface SimStats {
  ticks: number;
  activations: number;
  flips: number;
  defensiveRefreshes: number;
  overheadPct: number;
}
