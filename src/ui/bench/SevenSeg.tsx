/** Which segments light for each character. a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle. */
const SEGMENTS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  ' ': '',
  O: 'abcdef',
  P: 'abefg',
  E: 'adefg',
  N: 'abcef',
  H: 'bcefg',
  L: 'def',
  D: 'bcdeg',
  F: 'aefg',
  I: 'ef',
};

interface Props {
  /** Digits, or a short word from the letters a seven segment display can show. */
  value: string;
  color?: string;
  /** Unlit: false while the instrument is still powering on. */
  on?: boolean;
  className?: string;
}

const W = 26;
const H = 46;
const T = 5.5;
const STEP = W + 10;

/** A drawn seven segment display. Decorative: the value is always available as text nearby. */
export function SevenSeg({ value, color = '#ff4a2e', on = true, className }: Props) {
  const chars = [...value];
  return (
    <svg
      className={`sevenseg ${className ?? ''}`}
      viewBox={`0 0 ${chars.length * STEP + 4} ${H + 8}`}
      aria-hidden="true"
      style={{ color }}
    >
      <g transform="skewX(-6)">
        {chars.map((ch, i) => {
          const x = 8 + i * STEP;
          const y = 4;
          const lit = on ? (SEGMENTS[ch] ?? '') : '';
          const shapes: Record<string, [number, number, number, number]> = {
            a: [x + T, y, W - T * 2, T],
            g: [x + T, y + H / 2 - T / 2, W - T * 2, T],
            d: [x + T, y + H - T, W - T * 2, T],
            f: [x, y + T * 0.8, T, H / 2 - T * 1.3],
            b: [x + W - T, y + T * 0.8, T, H / 2 - T * 1.3],
            e: [x, y + H / 2 + T * 0.5, T, H / 2 - T * 1.3],
            c: [x + W - T, y + H / 2 + T * 0.5, T, H / 2 - T * 1.3],
          };
          return Object.entries(shapes).map(([k, [sx, sy, sw, sh]]) => (
            <rect key={`${i}${k}`} x={sx} y={sy} width={sw} height={sh} rx={2} className={lit.includes(k) ? 'seg on' : 'seg'} />
          ));
        })}
      </g>
    </svg>
  );
}
