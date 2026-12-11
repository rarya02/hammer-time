import type { SimConfig, SimConfigInput } from './types';

export const DEFAULT_CONFIG: SimConfig = {
  rows: 16,
  cols: 32,
  seed: 1,
  refreshInterval: 64,
  disturbance: {
    d1: 0.004,
    d2: 0,
    doubleSidedBoost: 3,
    pairWindow: 8,
  },
  thresholds: {
    min: 0.8,
    max: 1,
    weakFraction: 0,
    weakMin: 0.3,
    weakMax: 0.6,
  },
  overrides: [],
  refreshDisturbs: true,
};

export function resolveConfig(input: SimConfigInput = {}): SimConfig {
  return {
    ...DEFAULT_CONFIG,
    ...input,
    disturbance: { ...DEFAULT_CONFIG.disturbance, ...input.disturbance },
    thresholds: { ...DEFAULT_CONFIG.thresholds, ...input.thresholds },
    overrides: input.overrides ?? [],
  };
}
