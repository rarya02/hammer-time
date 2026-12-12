/** Canvas colors. Kept in sync with the CSS custom properties in styles.css. */
export const PALETTE = {
  bg: '#07090d',
  gridLine: '#111720',
  text: '#c9d4e0',
  dim: '#5b6675',
  attackerHue: 38,
  victimHue: 178,
  target: '#ff4d8d',
  flip: '#ff4d8d',
  refresh: '92, 255, 157',
  window: '160, 200, 255',
  extra: '160, 200, 255',
  hover: 'rgba(255, 181, 71, 0.55)',
} as const;

/** 33 step brightness lookup for a hue, from fully leaked (0) to full charge (32). */
export function chargeRamp(hue: number, sat: number, minL: number, maxL: number): string[] {
  return Array.from({ length: 33 }, (_, i) => `hsl(${hue} ${sat}% ${minL + ((maxL - minL) * i) / 32}%)`);
}
