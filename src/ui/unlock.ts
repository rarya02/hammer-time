import { ATTACK_LEVELS, DEFEND_LEVELS, type Level } from '../levels';
import type { Progress } from './progress';

/** Every contract, in the order they are numbered: 01 to 07 are Act 1, 08 to 10 are Act 2. */
export const CONTRACTS: Level[] = [...ATTACK_LEVELS, ...DEFEND_LEVELS];

/** The sandbox opens once this many attack contracts are closed. */
export const SANDBOX_AFTER = 3;

/** A chip is open once the one before it on the bench is closed. Conceding The Wall counts. */
export function isUnlocked(levelId: string, progress: Progress, unlockAll: boolean): boolean {
  const i = CONTRACTS.findIndex((l) => l.id === levelId);
  if (i <= 0 || unlockAll) return true;
  return !!progress[CONTRACTS[i - 1].id]?.completed;
}

export function sandboxUnlocked(progress: Progress, unlockAll: boolean): boolean {
  return unlockAll || ATTACK_LEVELS.slice(0, SANDBOX_AFTER).every((l) => progress[l.id]?.completed);
}

/** Where a contract sits: its act, its number, and the ones on either side. */
export function placeOf(levelId: string): { act: 1 | 2; number: number; prev: Level | null; next: Level | null } | null {
  const i = CONTRACTS.findIndex((l) => l.id === levelId);
  if (i < 0) return null;
  return { act: CONTRACTS[i].kind === 'attack' ? 1 : 2, number: i + 1, prev: CONTRACTS[i - 1] ?? null, next: CONTRACTS[i + 1] ?? null };
}
