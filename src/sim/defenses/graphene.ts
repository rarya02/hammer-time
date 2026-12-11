import type { Defense, DefenseContext, DefenseInternals, GrapheneEntry, RefreshOrder } from '../types';
import { CountingDefense, NOTHING, neighborsByDistance } from './base';

const EMPTY = -1;

/**
 * Graphene (Park et al., MICRO 2020), simplified. Uses the Misra-Gries
 * frequent item algorithm: `counters` entries plus one spillover counter.
 *
 * On activation of row r:
 *   - r tracked: its count goes up by 1.
 *   - else, if some entry's count equals the spillover count, r replaces it
 *     and gets count spillover + 1 (empty entries count as 0).
 *   - else the spillover count goes up by 1.
 * Whenever a tracked row's count reaches a multiple of `threshold`, every row
 * within `radius` is refreshed, nearest first.
 *
 * Counters reset at each regular refresh. If counters + 1 > W / threshold,
 * where W is the activations per window, the spillover count stays below the
 * threshold, so no row can reach `threshold` activations without being
 * caught. See grapheneGuarantee for the full damage bound.
 */
export class GrapheneDefense extends CountingDefense implements Defense {
  readonly id = 'graphene' as const;
  readonly counters: number;
  readonly threshold: number;
  readonly radius: number;
  private entries: GrapheneEntry[];
  private spillover = 0;
  private triggers = 0;

  constructor(counters: number, threshold: number, radius: number) {
    super();
    this.counters = Math.max(1, Math.floor(counters));
    this.threshold = Math.max(1, Math.floor(threshold));
    this.radius = Math.max(1, Math.floor(radius));
    this.entries = this.emptyTable();
  }

  private emptyTable(): GrapheneEntry[] {
    return Array.from({ length: this.counters }, () => ({ row: EMPTY, count: 0 }));
  }

  onActivate(row: number, ctx: DefenseContext): RefreshOrder {
    let entry = this.entries.find((e) => e.row === row);
    if (entry) {
      entry.count++;
    } else {
      const slot = this.entries.find((e) => e.count === this.spillover);
      if (slot) {
        slot.row = row;
        slot.count = this.spillover + 1;
        entry = slot;
      } else {
        this.spillover++;
      }
    }
    if (entry && entry.count % this.threshold === 0) {
      this.triggers++;
      return this.order(neighborsByDistance(row, this.radius), ctx);
    }
    return NOTHING;
  }

  onTick(): RefreshOrder {
    return NOTHING;
  }

  onWindowRefresh(): void {
    this.entries = this.emptyTable();
    this.spillover = 0;
  }

  inspect(): DefenseInternals {
    return {
      id: 'graphene',
      counters: this.counters,
      threshold: this.threshold,
      radius: this.radius,
      entries: this.entries.map((e) => ({ ...e })),
      spillover: this.spillover,
      triggers: this.triggers,
    };
  }
}

export interface GrapheneGuaranteeInput {
  counters: number;
  threshold: number;
  radius: number;
  /** Workload activations per regular refresh window (one per tick). */
  refreshInterval: number;
  d1: number;
  d2: number;
  doubleSidedBoost: number;
  refreshDisturbs: boolean;
}

export interface GrapheneGuarantee {
  /** True when the structural assumptions hold and the bound is valid. */
  valid: boolean;
  /** Upper bound on charge loss any intact cell can reach. */
  maxLoss: number;
  assumptions: string[];
  violations: string[];
}

/**
 * Worst case charge loss any cell V can accumulate between two restorations
 * (a restoration is a regular refresh, an activation of V, or a refresh of V).
 *
 * Assumptions:
 *   A1. counters + 1 > W / T, so the spillover count stays below T and a
 *       row can never reach T activations without being tracked.
 *   A2. radius >= 2 when d2 > 0 (radius >= 1 otherwise), so every row that
 *       can disturb V directly also refreshes V when it triggers.
 *   A3. Counters reset exactly when the regular refresh restores all rows.
 *   A4. Graphene only counts workload activations. Refreshes it orders are
 *       not counted, so their disturbance is bounded separately below.
 *
 * Terms, with b = doubleSidedBoost:
 *   Direct: V-1 and V+1 can each be activated at most T times before one of
 *     them triggers and refreshes V: 2 * T * b * d1. Same for V-2 and V+2
 *     with d2: 2 * T * d2.
 *   Refresh induced (only if refreshDisturbs): a refresh of a row within
 *     distance 2 of V disturbs V by at most b * d1 + d2. Such refreshes come
 *     from triggers of rows at distance 3 or 4, which do not refresh V. Each
 *     window holds at most W / T + 4 of those triggers (each of the 4 rows
 *     can trigger once early through spillover). The trigger that restores V
 *     can disturb V once before reaching it in its list, and the restoring
 *     event can leave at most 2 more disturbances after it (when V itself
 *     triggers, all four neighbors get refreshed after V). That adds 3 more.
 *     Total: (W / T + 7) * (b * d1 + d2).
 */
export function grapheneGuarantee(input: GrapheneGuaranteeInput): GrapheneGuarantee {
  const { counters, threshold: T, radius, refreshInterval: W, d1, d2, doubleSidedBoost: b } = input;
  const assumptions = [
    `A1: counters + 1 > W / T (${counters} + 1 > ${W} / ${T})`,
    `A2: radius >= ${d2 > 0 ? 2 : 1} (radius is ${radius})`,
    'A3: counters reset in step with the regular refresh window',
    'A4: refreshes ordered by Graphene are not counted, so they are bounded separately',
  ];
  const violations: string[] = [];
  if (!(counters + 1 > W / T)) violations.push('A1: too few counters for this threshold and window');
  if (radius < (d2 > 0 ? 2 : 1)) violations.push('A2: radius does not cover every disturbing row');

  const direct = 2 * T * b * d1 + 2 * T * d2;
  const induced = input.refreshDisturbs ? (W / T + 7) * (b * d1 + d2) : 0;
  return {
    valid: violations.length === 0,
    maxLoss: direct + induced,
    assumptions,
    violations,
  };
}
