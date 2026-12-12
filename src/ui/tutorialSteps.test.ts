import { describe, expect, it } from 'vitest';
import { STEP_FLIP, STEP_LOCK, STEP_MEMORY, STEP_ROW, STEP_RUN, STEP_WATCH, tutorialStep } from './tutorialSteps';

const idle = { rowInPattern: false, started: false, flipped: false };

describe('tutorial step', () => {
  it('walks the two read-only steps with Next, then waits for the row', () => {
    expect(tutorialStep(0, idle)).toBe(STEP_MEMORY);
    expect(tutorialStep(1, idle)).toBe(STEP_LOCK);
    expect(tutorialStep(2, idle)).toBe(STEP_ROW);
    expect(tutorialStep(9, idle)).toBe(STEP_ROW);
  });

  it('follows what the player does', () => {
    expect(tutorialStep(2, { ...idle, rowInPattern: true })).toBe(STEP_RUN);
    expect(tutorialStep(2, { rowInPattern: true, started: true, flipped: false })).toBe(STEP_WATCH);
    expect(tutorialStep(2, { rowInPattern: true, started: true, flipped: true })).toBe(STEP_FLIP);
  });

  it('skips ahead when the player acts before being told to', () => {
    expect(tutorialStep(0, { ...idle, rowInPattern: true })).toBe(STEP_RUN);
    expect(tutorialStep(0, { rowInPattern: true, started: true, flipped: false })).toBe(STEP_WATCH);
  });

  it('steps back when the player undoes an action', () => {
    // Removed the row before running.
    expect(tutorialStep(2, idle)).toBe(STEP_ROW);
    // Reset mid run: the row is still in the pattern, so Run is next again.
    expect(tutorialStep(2, { rowInPattern: true, started: false, flipped: false })).toBe(STEP_RUN);
  });
});
