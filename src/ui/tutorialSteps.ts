/**
 * Tutorial progress for the first contract.
 *
 * The step is derived from what the player has actually done, so acting
 * ahead of the instructions (adding the row early, pressing Run early) moves
 * the tutorial forward instead of leaving it out of sync, and undoing an
 * action (removing the row, resetting) moves it back.
 */

export const STEP_MEMORY = 0;
export const STEP_LOCK = 1;
export const STEP_ROW = 2;
export const STEP_RUN = 3;
export const STEP_WATCH = 4;
export const STEP_FLIP = 5;

export interface TutorialFacts {
  /** The tutorial row is in the pattern. */
  rowInPattern: boolean;
  /** At least one tick has run, or the simulation is running. */
  started: boolean;
  /** The lock bit has flipped. */
  flipped: boolean;
}

/**
 * @param read How many of the two read-only steps the player has dismissed
 *   with Next (0, 1 or 2).
 */
export function tutorialStep(read: number, facts: TutorialFacts): number {
  if (facts.flipped) return STEP_FLIP;
  if (facts.started) return STEP_WATCH;
  if (facts.rowInPattern) return STEP_RUN;
  return Math.max(STEP_MEMORY, Math.min(STEP_ROW, Math.floor(read)));
}
