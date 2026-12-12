/** Canvas colors. Kept in sync by hand with the tokens in styles/tokens.css. */
export const PALETTE = {
  bg: '#050609',
  /** Rows in the pattern: --amber. */
  attackerHue: 36,
  /** Idle cells: --teal. */
  victimHue: 174,
  /** Lock bit brackets: --lock. */
  target: '#f6f1e1',
  /** Flips, and nothing else: --flip, with marks in --flip-ink. */
  flip: '#ff3d81',
  flipInk: '#1a0510',
  flipRgb: '255, 61, 129',
  /** Defense refresh sweeps: --green. */
  refresh: '92, 255, 157',
  window: '160, 200, 255',
  extra: '160, 200, 255',
  pulse: '255, 181, 71',
  hover: 'rgba(255, 181, 71, 0.6)',
  bitOnBright: 'rgba(3, 20, 22, 0.72)',
  bitOnDark: 'rgba(201, 212, 224, 0.5)',
  font: "'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace",
} as const;

/** 33 step brightness lookup for a hue, from fully leaked (0) to full charge (32). */
export function chargeRamp(hue: number, sat: number, minL: number, maxL: number): string[] {
  return Array.from({ length: 33 }, (_, i) => `hsl(${hue} ${sat}% ${minL + ((maxL - minL) * i) / 32}%)`);
}
