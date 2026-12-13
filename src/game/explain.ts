import type { AttackLevel, DefendLevel } from '../levels';
import type { DefenseInternals, DefenseSpec } from '../sim';

const pad2 = (n: number) => n.toString().padStart(2, '0');
const pctOf = (f: number) => `${Math.round(f * 100)}%`;

/** The moment a run turned against the attacker. Recorded by the game controller. */
export interface SaveMoment {
  tick: number;
  low: number;
  cause: 'window' | 'extra' | 'defense';
  struck: number | null;
  internals: DefenseInternals;
}

/**
 * Why a run ended with the lock bit still standing, in plain words, built
 * from what the sim actually did.
 *
 * @param trace The lock bit's remaining charge margin after each tick
 *   (1 untouched, 0 at the flip).
 * @param save The lowest point from which the bit was filled back up, if any.
 */
export function explainHeld(level: AttackLevel, pattern: readonly number[], trace: readonly number[], save: SaveMoment | null): string {
  const lockRow = level.target.row;
  const rows = [...new Set(pattern)];
  const drained = trace.some((f) => f < 1);

  if (!drained) {
    const nearest = rows.reduce((best, r) => (Math.abs(r - lockRow) < Math.abs(best - lockRow) ? r : best), rows[0]);
    const gap = Math.abs(nearest - lockRow);
    if (gap > 1) {
      return `Row ${pad2(nearest)} is ${gap} rows away from the lock bit. Opening a row only makes the rows right next to it leak, so row ${pad2(lockRow)} never leaked.`;
    }
    return `Row ${pad2(lockRow)} is still full. Each time a row next to it was opened, the leak was undone on the same tick.`;
  }

  if (save) {
    const was = `The lock bit was down to ${pctOf(save.low)} just before tick ${save.tick}.`;
    const struck = save.struck !== null ? `row ${pad2(save.struck)}` : 'a row';
    if (save.cause === 'window') {
      return `${was} Then the regular refresh filled every cell back up, and the next window went the same way.`;
    }
    if (save.cause === 'extra') {
      const n = save.internals.id === 'refreshRate' ? save.internals.multiplier : 2;
      return `${was} Then an extra refresh filled every cell back up. This chip refreshes ${n} times in every window.`;
    }
    switch (save.internals.id) {
      case 'para':
        return `${was} Then PARA's coin came up as you opened ${struck}, and it refreshed the rows on both sides, row ${pad2(lockRow)} included.`;
      case 'trr':
        return `${was} Then TRR counted ${struck} for the ${ordinal(save.internals.threshold)} time and refreshed the rows on both sides, row ${pad2(lockRow)} included.`;
      case 'graphene':
        return `${was} Then Graphene's count for ${struck} reached ${save.internals.threshold}, and it refreshed every row within ${save.internals.radius} of it.`;
      default:
        return `${was} Then the defense refreshed row ${pad2(lockRow)}.`;
    }
  }

  let low = 1;
  for (const f of trace) low = Math.min(low, f);
  return `The lock bit was down to ${pctOf(low)} when the budget ran out at tick ${trace.length - 1}.`;
}

function ordinal(n: number): string {
  const words = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
  return words[n] ?? `${n}th`;
}

/**
 * Why a defense let a bit flip, in plain words.
 *
 * @param flipRow The row of the bit that flipped.
 */
export function explainBreach(level: DefendLevel, spec: DefenseSpec, flipRow: number, tick: number, internals: DefenseInternals | null): string {
  const where = `A bit in row ${pad2(flipRow)} flipped on tick ${tick}.`;
  const attackers = [...new Set(level.attackPattern)];
  const far = !attackers.some((r) => Math.abs(r - flipRow) === 1);
  switch (spec.id) {
    case 'none':
      return `${where} Nothing was watching, and one refresh window is long enough for this attacker.`;
    case 'refreshRate':
      return `${where} Refreshing ${spec.multiplier} ${spec.multiplier === 1 ? 'time' : 'times'} per window still leaves gaps long enough for this attacker.`;
    case 'para': {
      const hits = internals?.id === 'para' ? internals.hits : 0;
      return `${where} PARA's coin came up ${hits} ${hits === 1 ? 'time' : 'times'} before that, but the attacker got a long enough run without it.`;
    }
    case 'trr':
      if (spec.tableSize < attackers.length) {
        return `${where} The table holds ${spec.tableSize} ${spec.tableSize === 1 ? 'row' : 'rows'} and the attacker cycles through ${attackers.length}, so every row was pushed out before it reached ${spec.threshold}.`;
      }
      if (far) {
        return `${where} TRR refreshed the rows next to the attacker. The bit that flipped is two rows away, and each of those refreshes opens a row right next to it.`;
      }
      return `${where} TRR waits until a row has been opened ${spec.threshold} times before it acts. The bit flipped first.`;
    case 'graphene':
      if (far && spec.radius < 2) {
        return `${where} Graphene refreshed only the rows next to the attacker. The bit that flipped is two rows away, and each of those refreshes opens a row right next to it.`;
      }
      return `${where} Graphene waits until a row has been opened ${spec.threshold} times before it acts. The bit flipped first.`;
  }
}
