import { DEFAULT_CONFIG, type DefenseSpec, type SimConfig } from '../sim';

/** Default sandbox setup: the standard chip with a few weak cells scattered around. */
export const SANDBOX_START: SimConfig = {
  ...DEFAULT_CONFIG,
  seed: 2026,
  thresholds: { ...DEFAULT_CONFIG.thresholds, weakFraction: 0.03 },
};

export interface SandboxPreset {
  id: 'single' | 'double' | 'many' | 'half-double';
  name: string;
  /** Shown when the preset loads: what to watch and what to try next. */
  description: string;
  pattern: number[];
  config: SimConfig;
  defense: DefenseSpec;
  /** The victim row the preset is aimed at. */
  victimRow: number;
}

const V = 8;

/**
 * Each preset loads a chip and defense chosen so its effect shows up within
 * the first few refresh windows. Tests in sandbox.test.ts pin the outcomes.
 */
export const SANDBOX_PRESETS: SandboxPreset[] = [
  {
    id: 'single',
    name: 'Single-sided',
    description:
      'Hammering row 7 alone makes rows 6 and 8 leak about 0.26 of their charge per window. The weak cells flip; the strong ones never do.',
    pattern: [V - 1],
    config: {
      ...SANDBOX_START,
      thresholds: { ...SANDBOX_START.thresholds, weakFraction: 0.15, weakMin: 0.12, weakMax: 0.3 },
    },
    defense: { id: 'none' },
    victimRow: V,
  },
  {
    id: 'double',
    name: 'Double-sided',
    description:
      'Rows 7 and 9 are opened in turn, so row 8 between them leaks three times as fast. Every weak cell in row 8 flips. Try single-sided on this chip: nothing flips.',
    pattern: [V - 1, V + 1],
    config: {
      ...SANDBOX_START,
      thresholds: { ...SANDBOX_START.thresholds, weakFraction: 0.15, weakMin: 0.3, weakMax: 0.6 },
    },
    defense: { id: 'none' },
    victimRow: V,
  },
  {
    id: 'many',
    name: 'Many-sided',
    description:
      'Five rows against a 4 entry TRR table. Every row is pushed out before it reaches the threshold, so TRR never acts (watch its table) and rows 8, 10 and 12 flip. Raise the table to 5 entries and it holds.',
    pattern: [V - 1, V + 1, V - 5, V + 5, V + 3],
    config: {
      ...SANDBOX_START,
      thresholds: { ...SANDBOX_START.thresholds, weakFraction: 0.15, weakMin: 0.2, weakMax: 0.3 },
    },
    defense: { id: 'trr', tableSize: 4, threshold: 8 },
    victimRow: V,
  },
  {
    id: 'half-double',
    name: 'Half-Double',
    description:
      'Hammer rows 6 and 10, two away from row 8. TRR catches them and refreshes rows 7 and 9. Each refresh opens its row, so row 8 leaks and flips. Switch to No defense: nothing flips.',
    pattern: [V - 2, V + 2],
    config: {
      ...SANDBOX_START,
      disturbance: { ...SANDBOX_START.disturbance, d2: 0.0015 },
      thresholds: { ...SANDBOX_START.thresholds, weakFraction: 0.15, weakMin: 0.15, weakMax: 0.25 },
    },
    defense: { id: 'trr', tableSize: 2, threshold: 4 },
    victimRow: V,
  },
];
