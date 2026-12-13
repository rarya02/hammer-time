import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../motion';

/** Five by seven letters, built from the same wells as the chip. */
const GLYPHS: Record<string, string[]> = {
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
};

interface Cell {
  x: number;
  y: number;
  /** 0 for HAMMER, 1 for TIME. */
  word: 0 | 1;
  phase: number;
}

function layout(words: string[], oneLine: boolean): { cells: Cell[]; cols: number; rows: number } {
  const cells: Cell[] = [];
  const widths = words.map((w) => w.length * 6 - 1);
  const cols = oneLine ? widths[0] + 4 + widths[1] : Math.max(...widths);
  let seed = 99;
  words.forEach((word, wi) => {
    const x0 = oneLine ? (wi === 0 ? 0 : widths[0] + 4) : Math.floor((cols - widths[wi]) / 2);
    const y0 = oneLine ? 0 : wi * 9;
    [...word].forEach((ch, ci) => {
      GLYPHS[ch].forEach((row, ry) =>
        [...row].forEach((bit, rx) => {
          if (bit !== '1') return;
          seed = (seed * 1664525 + 1013904223) >>> 0;
          cells.push({ x: x0 + ci * 6 + rx, y: y0 + ry, word: wi as 0 | 1, phase: (seed / 4294967296) * 6.283 });
        }),
      );
    });
  });
  return { cells, cols, rows: oneLine ? 7 : 16 };
}

/**
 * The logo. Its letters are made of charged cells that shimmer under the
 * lamp, and every few seconds one of them leaks away and flips, until a
 * refresh puts it back. The game's whole story in the title.
 */
export function LogoCanvas({ on = true }: { on?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // When the power came on. Lit from the start unless the bench began dark.
  const onAt = useRef<number | null>(on ? -Infinity : null);
  if (on && onAt.current === null) onAt.current = performance.now();
  if (!on) onAt.current = null;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = prefersReducedMotion();
    let raf = 0;
    let w = 0;
    let unit = 0;
    let grid = layout(['HAMMER', 'TIME'], true);
    // The cell that is currently going wrong.
    let victim = -1;
    let t0 = performance.now() + 2600;

    const size = () => {
      const width = canvas.clientWidth;
      if (width <= 0) return;
      const oneLine = width >= 620;
      grid = layout(['HAMMER', 'TIME'], oneLine);
      unit = Math.floor(width / grid.cols);
      w = unit * grid.cols;
      const h = unit * grid.rows;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, (width - w) / 2, 0);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(canvas);

    const DRAIN = 900;
    const HOLD = 1500;
    const SWEEP = 500;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (unit === 0) return;
      ctx.clearRect(-unit, -unit, w + unit * 2, unit * grid.rows + unit * 2);
      const gap = Math.max(1.5, unit * 0.1);
      const t = now - t0;
      const lit = onAt.current;
      if (lit === null) {
        // Power off: the wells are there, with nothing in them.
        victim = -1;
        t0 = now + 2600;
      }
      if (!reduced && lit !== null && t > DRAIN + HOLD + SWEEP) {
        victim = Math.floor(Math.random() * grid.cells.length);
        t0 = now + 2200 + Math.random() * 2600;
      }
      grid.cells.forEach((cell, i) => {
        const x = cell.x * unit + gap / 2;
        const y = cell.y * unit + gap / 2;
        const s = unit - gap;
        // Power on fills the letters from left to right, like a refresh crossing the chip.
        const power = lit === null ? 0 : reduced ? 1 : Math.max(0, Math.min(1, (now - lit - cell.x * 11) / 380));
        let level = power;
        let flipped = false;
        let sweep = power > 0 && power < 1 ? 0.6 * (1 - power) : 0;
        if (i === victim && t >= 0) {
          if (t < DRAIN) level = power * (1 - 0.8 * (t / DRAIN));
          else if (t < DRAIN + HOLD) flipped = true;
          else sweep = 1 - (t - DRAIN - HOLD) / SWEEP;
        }
        // Bloom: each lit cell throws a little light around itself.
        if (!flipped && power > 0) {
          ctx.fillStyle = cell.word === 0 ? `rgba(255, 236, 190, ${0.1 * power})` : `rgba(255, 170, 50, ${0.14 * power})`;
          ctx.fillRect(x - s * 0.45, y - s * 0.45, s * 1.9, s * 1.9);
        }
        // The well
        ctx.fillStyle = '#0a1418';
        ctx.fillRect(x, y, s, s);
        if (flipped) {
          const jolt = Math.max(0, 1 - (t - DRAIN) / 160);
          ctx.fillStyle = '#ff3d81';
          ctx.fillRect(x - jolt * 3, y - jolt * 3, s + jolt * 6, s + jolt * 6);
          ctx.strokeStyle = '#1a0510';
          ctx.lineWidth = Math.max(2, s / 6);
          const m = s * 0.26;
          ctx.beginPath();
          ctx.moveTo(x + m, y + m);
          ctx.lineTo(x + s - m, y + s - m);
          ctx.moveTo(x + s - m, y + m);
          ctx.lineTo(x + m, y + s - m);
          ctx.stroke();
          return;
        }
        if (power <= 0) {
          // An empty well: just the glass edge, so the name can be made out in the dark.
          ctx.fillStyle = 'rgba(160, 200, 205, 0.1)';
          ctx.fillRect(x, y, s, 1);
          ctx.fillRect(x, y, 1, s);
          return;
        }
        const shimmer = reduced ? 0 : Math.sin(now * 0.0016 + cell.phase);
        const light = 62 + shimmer * 5;
        ctx.fillStyle = cell.word === 0 ? `hsl(44 60% ${light + 22}%)` : `hsl(36 100% ${light}%)`;
        const fh = (s - 2) * level;
        ctx.fillRect(x + 1, y + s - 1 - fh, s - 2, fh);
        // Darker toward the bottom, a glass edge on the left.
        ctx.fillStyle = cell.word === 0 ? 'rgba(150, 120, 60, 0.35)' : 'rgba(170, 80, 0, 0.45)';
        ctx.fillRect(x + 1, y + s - 1 - Math.min(fh, s * 0.3), s - 2, Math.min(fh, s * 0.3));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.fillRect(x + 2, y + s - 1 - fh + 1, Math.max(1.5, s * 0.12), Math.max(0, fh - 3));
        if (level < 0.98 && level > 0.02) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(x + 1, y + s - 1 - fh, s - 2, 2);
        }
        if (sweep > 0) {
          ctx.fillStyle = `rgba(92, 255, 157, ${0.85 * sweep})`;
          ctx.fillRect(x - 2, y - 2, s + 4, s + 4);
        }
        if (!reduced && power >= 1) {
          const tw = Math.sin(now * 0.0011 + cell.phase * 4);
          if (tw > 0.97) {
            ctx.fillStyle = `rgba(255, 255, 255, ${(tw - 0.97) * 22})`;
            ctx.fillRect(x, y, s, s);
          }
        }
      });
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="logo-canvas" aria-hidden="true" />;
}
