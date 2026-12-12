import type { AttackLevel } from '../levels';

const pad2 = (n: number) => n.toString().padStart(2, '0');

/**
 * Why a run ended with the lock bit still standing, in plain words.
 *
 * @param trace The lock bit's remaining charge margin after each tick
 *   (1 untouched, 0 at the flip), as recorded by the controller.
 */
export function explainHeld(level: AttackLevel, pattern: readonly number[], trace: readonly number[], refreshInterval: number): string {
  const lockRow = level.target.row;
  const rows = [...new Set(pattern)];
  const adjacent = rows.filter((r) => Math.abs(r - lockRow) === 1);
  if (adjacent.length === 0) {
    const nearest = rows.reduce((best, r) => (Math.abs(r - lockRow) < Math.abs(best - lockRow) ? r : best), rows[0]);
    const gap = Math.abs(nearest - lockRow);
    return `Row ${pad2(nearest)} is ${gap} rows away from the lock bit. A strike only drains the rows right next to it, so row ${pad2(lockRow)} never lost any charge.`;
  }
  // Find the lowest point, and the refresh that undid it.
  let low = 1;
  let lowTick = 0;
  for (let t = 1; t < trace.length; t++) {
    if (trace[t] < low) {
      low = trace[t];
      lowTick = t;
    }
  }
  const refreshTick = (Math.floor(lowTick / refreshInterval) + 1) * refreshInterval;
  const left = Math.round(low * 100);
  if (refreshTick < trace.length) {
    return `The lock bit was down to ${left}% at tick ${lowTick}. Then the refresh at tick ${refreshTick} filled it back up, and the next window went the same way.`;
  }
  return `The lock bit was down to ${left}% when the budget ran out at tick ${trace.length - 1}.`;
}
