import type { DefenseId, DefenseSpec, SimConfigInput } from '../sim';

export interface Target {
  row: number;
  col: number;
}

interface LevelBase {
  id: string;
  title: string;
  /** One line shown before play. */
  briefing: string;
  hint: string;
  /** Short "what just happened" shown on completion. */
  debrief: string;
  sim: SimConfigInput;
  target: Target;
  tickBudget: number;
}

export interface AttackLevel extends LevelBase {
  kind: 'attack';
  defense: DefenseSpec;
  /** Rows the player may activate. Every other row is a locked victim row. */
  attackerRows: number[];
  maxPatternLength: number;
  /** A known winning pattern. Tests prove it flips the target within budget. */
  solution?: number[];
  /** Patterns a player is likely to try that must NOT win. Tests prove it. */
  traps: number[][];
  /** For levels that cannot be won: shown after conceding. */
  concede?: { afterFailedRuns: number; explanation: string };
}

/**
 * The family of attacks a defender level represents. The scripted pattern is
 * one member of it. Sizing rules are judged against the whole class, so a
 * defense tuned to beat only the exact script does not get full marks.
 */
export interface AttackClass {
  name: string;
  /** Distinct aggressor rows an attacker in this class may use. */
  rows: number;
}

export interface DefendLevel extends LevelBase {
  kind: 'defend';
  /** The scripted attacker's looped pattern. */
  attackPattern: number[];
  attackClass: AttackClass;
  allowedDefenses: DefenseId[];
  startDefense: DefenseSpec;
  /** Overhead percentage for full marks: the best sound defense, rounded up. */
  par: number;
  /** A known good defense: zero flips with overhead at or below par. */
  reference: DefenseSpec;
  /** Defenses that must let a bit flip. Tests prove it. */
  failing: DefenseSpec[];
}

export type Level = AttackLevel | DefendLevel;
