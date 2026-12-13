import { INTRO_BYTE, INTRO_FLIP_BIT, INTRO_TIMELINE, RACE, type BeatId, type HammerRace } from '../../game/intro';
import { CHIPS, LAB, VENDOR } from '../../game/story';
import { ATTACK_LEVELS } from '../../levels';
import { C, FLIP_LINE, TEAL, TEAL_DEEP } from '../bench/die';
import { playBlip, sfx } from '../sound';

/**
 * The pictures of the intro, one per beat, drawn with the same cells,
 * liquid and flips as the chip on the bench (the colors and the flip line
 * come straight from the die renderer).
 *
 * Every scene but one is a pure function of time: nothing is remembered
 * between frames. That makes a still for reduced motion the same code at one
 * fixed moment, and lets a scene loop or be replayed without any cleanup.
 * The exception is the beat the player does, which draws the state of a race.
 */

export interface Stage {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Wall clock in milliseconds, for the shimmer that never stops. */
  clock: number;
  reduced: boolean;
  /** A touch screen: prompts say tap, not press. */
  touch: boolean;
}

/** What the beat the player does is drawn from. */
export interface Live {
  race: HammerRace;
  /** Seconds, on the race's own clock. */
  now: number;
  touch: boolean;
}

export interface Cue {
  /** Seconds into the scene. */
  at: number;
  play: () => void;
  /** Also played, once, when the scene is shown as a still. */
  still?: boolean;
}

export interface Scene {
  /** Seconds after which the scene starts over. Infinity holds on its last frame. */
  loop: number;
  /** The moment shown when motion is switched off. */
  still: number;
  /** How many times round the sounds are played. After that the picture loops in silence. */
  soundLoops: number;
  cues: Cue[];
  /** Drawn from the state of a race the player is running, not from time alone. */
  interactive?: boolean;
  draw: (s: Stage, t: number, live?: Live) => void;
}

const LEGEND = "'Barlow Condensed', 'Arial Narrow', 'Helvetica Neue', sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace";
const INK = '#f1ead6';
const DIM = '#8b97a8';
const AMBER = '#ffb547';
const GOLD = 'rgba(217, 180, 90, 0.55)';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A fixed pseudo-random number from 0 to 1 for a whole number. */
function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- drawing

interface WellOpts {
  level: number;
  /** In the row that is open: drawn amber. The value is how white the strike has made it, 0 to 1. */
  hot?: number | null;
  flipped?: boolean;
  /** Show the red line the level must reach for the bit to flip. */
  line?: boolean;
  phase?: number;
  /** Seconds since it flipped, for the jolt. */
  flipAge?: number;
  /** The lock bit: its liquid is pale, as on the bench. */
  pale?: boolean;
}

/** One cell, as the die draws it: a dark well, liquid to its level, a glass edge. */
function well(s: Stage, x0: number, y0: number, w0: number, h0: number, o: WellOpts): void {
  const { ctx } = s;
  const gap = Math.max(1.5, Math.min(7, w0 * 0.12));
  const x = x0 + gap / 2;
  const y = y0 + gap / 2;
  const w = w0 - gap;
  const h = h0 - gap;
  const inset = Math.max(1, w * 0.035);

  if (o.flipped) {
    const jolt = s.reduced ? 0 : Math.max(0, 1 - (o.flipAge ?? 1) / 0.16) * w * 0.12;
    ctx.fillStyle = C.flip;
    ctx.fillRect(x - jolt, y - jolt, w + jolt * 2, h + jolt * 2);
    // A cross, so a flip never depends on color alone.
    ctx.strokeStyle = C.flipInk;
    ctx.lineWidth = Math.max(1.5, w / 7);
    const m = Math.min(w, h) * 0.26;
    ctx.beginPath();
    ctx.moveTo(x + m, y + m);
    ctx.lineTo(x + w - m, y + h - m);
    ctx.moveTo(x + w - m, y + m);
    ctx.lineTo(x + m, y + h - m);
    ctx.stroke();
    return;
  }

  const hot = o.hot !== undefined && o.hot !== null;
  ctx.fillStyle = hot ? C.wellHot : C.well;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = hot ? '#5a3508' : C.wellRim;
  ctx.fillRect(x, y, w, Math.max(1, h * 0.03));

  if (hot) {
    const white = clamp01(o.hot ?? 0);
    ctx.fillStyle = `rgb(255, ${Math.round(181 + 60 * white)}, ${Math.round(71 + 150 * white)})`;
    ctx.fillRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
    ctx.fillStyle = 'rgba(190, 96, 8, 0.85)';
    const foot = Math.max(3, h * 0.1);
    ctx.fillRect(x + inset, y + h - inset - foot, w - inset * 2, foot);
  } else if (o.level > 0.012) {
    const fh = Math.max(1.5, (h - inset * 2) * clamp01(o.level));
    const fy = y + h - inset - fh;
    const shade = s.reduced ? 6 : Math.round(5.5 + 5.5 * Math.sin(s.clock * 0.0012 + (o.phase ?? 0)));
    ctx.fillStyle = o.pale ? C.lock : TEAL[shade];
    ctx.fillRect(x + inset, fy, w - inset * 2, fh);
    const deep = Math.min(fh, h * 0.34);
    ctx.fillStyle = o.pale ? '#d9c99a' : TEAL_DEEP[shade];
    ctx.fillRect(x + inset, y + h - inset - deep, w - inset * 2, deep);
    if (o.level < 0.985) {
      ctx.fillStyle = C.meniscus;
      ctx.fillRect(x + inset, fy, w - inset * 2, Math.min(fh, Math.max(2, h * 0.04)));
    }
  }
  if (w >= 9) {
    ctx.fillStyle = `rgba(255, 255, 255, ${hot ? 0.4 : 0.16})`;
    ctx.fillRect(x + inset + w * 0.05, y + h * 0.08, Math.max(1.5, w * 0.11), h * 0.84);
  }
  if (o.line) {
    ctx.fillStyle = C.danger;
    const ly = y + h - inset - (h - inset * 2) * FLIP_LINE;
    ctx.fillRect(x, ly - 1, w, Math.max(2, h * 0.04));
  }
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

interface TextOpts {
  align?: CanvasTextAlign;
  color?: string;
  alpha?: number;
  font?: 'legend' | 'mono';
  weight?: number;
  spacing?: number;
}

function text(s: Stage, str: string, x: number, y: number, size: number, o: TextOpts = {}): number {
  const { ctx } = s;
  ctx.save();
  ctx.globalAlpha *= o.alpha ?? 1;
  ctx.font = `${o.weight ?? 700} ${size}px ${o.font === 'mono' ? MONO : LEGEND}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(o.spacing ?? 0) * size}px`;
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = o.color ?? INK;
  ctx.fillText(str, x, y);
  const width = ctx.measureText(str).width;
  ctx.restore();
  return width;
}

/** A strip of embossed label tape, like the ones stuck all over the bench. */
function tag(s: Stage, str: string, cx: number, cy: number, size: number, o: { red?: boolean; alpha?: number; color?: string } = {}): void {
  const { ctx } = s;
  const alpha = o.alpha ?? 1;
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `700 ${size}px ${LEGEND}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${0.16 * size}px`;
  const label = str.toUpperCase();
  const tw = ctx.measureText(label).width || label.length * size * 0.6;
  const bw = tw + size * 1.1;
  const bh = size * 1.55;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  rounded(ctx, cx - bw / 2 + 1, cy - bh / 2 + 3, bw, bh, 2);
  ctx.fill();
  ctx.fillStyle = o.red ? '#a32216' : '#151517';
  rounded(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(cx - bw / 2 + 1, cy - bh / 2, bw - 2, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = o.color ?? '#f4f1e8';
  // The letter spacing trails the last letter, so the text is nudged back to center.
  ctx.fillText(label, cx + 0.08 * size, cy + size * 0.06);
  ctx.restore();
}

/** The bare die under the wells: dark substrate in a gold frame, with faint bit lines. */
function substrate(s: Stage, x: number, y: number, w: number, h: number, cols: number, cw: number): void {
  const { ctx } = s;
  const pad = Math.max(6, cw * 0.16);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  rounded(ctx, x - pad - 2, y - pad + 4, w + pad * 2 + 4, h + pad * 2 + 4, 6);
  ctx.fill();
  ctx.fillStyle = C.substrate;
  rounded(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, 4);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(120, 170, 190, 0.06)';
  for (let c = 0; c < cols; c++) ctx.fillRect(x + c * cw + cw / 2 - 0.5, y - pad + 2, 1, h + pad * 2 - 4);
}

/** A flip: a flash, cracks, a ring and shards, as on the chip. `age` is seconds since it happened. */
function flipBurst(s: Stage, cx: number, cy: number, unit: number, age: number, seed: number): void {
  if (age < 0 || age > 0.9) return;
  const { ctx } = s;
  const t = age / 0.9;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (age < 0.25) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.42 * (1 - age / 0.25)})`;
    ctx.fillRect(0, 0, s.w, s.h);
  }
  if (!s.reduced) {
    const grow = Math.min(1, t / 0.18);
    ctx.strokeStyle = `rgba(255, 190, 215, ${1 - t})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + hash(seed + i) * 0.6;
      const len = unit * 2.4 * grow;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * len * 0.5 + Math.cos(a + 1.4) * unit * 0.2, cy + Math.sin(a) * len * 0.5 + Math.sin(a + 1.4) * unit * 0.2);
      ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    }
    ctx.stroke();
    for (let i = 0; i < 26; i++) {
      const a = hash(seed + 40 + i) * Math.PI * 2;
      const v = (0.12 + hash(seed + 80 + i) * 0.5) * unit * 4.2;
      const life = 0.4 + hash(seed + 120 + i) * 0.45;
      if (age > life) continue;
      const size = Math.max(2, unit * (0.05 + hash(seed + 160 + i) * 0.07));
      ctx.fillStyle = `rgba(255, 110, 170, ${1 - age / life})`;
      ctx.fillRect(cx + Math.cos(a) * v * age, cy + Math.sin(a) * v * age + unit * 2.2 * age * age, size, size);
    }
  }
  ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - t) * 0.9})`;
  ctx.lineWidth = 3 * (1 - t) + 1;
  ctx.beginPath();
  ctx.arc(cx, cy, unit * (s.reduced ? 0.9 : 0.6 + t * 4.5), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------- the hammered grid

interface Grid {
  x: number;
  y: number;
  cw: number;
  ch: number;
  rows: number;
  cols: number;
}

function gridAt(s: Stage, rows: number, cols: number, cy: number, maxW: number, maxH: number): Grid {
  const cw = Math.floor(Math.min((s.w * maxW) / cols, (s.h * maxH) / rows));
  const ch = cw;
  return { x: Math.round((s.w - cw * cols) / 2), y: Math.round(cy - (ch * rows) / 2), cw, ch, rows, cols };
}

interface Hammer {
  hotRow: number;
  /** When the hot row is opened, each time. */
  strikes: readonly number[];
  /** The row is amber between these times. */
  hotFrom: number;
  hotUntil: number;
  level: (row: number, col: number, strikesSoFar: number, t: number) => number;
  flippedAt?: (row: number, col: number) => number | null;
  line?: (row: number, col: number) => boolean;
  /** When the refresh sweeps the grid, if it does. */
  sweepAt?: number;
  /** Opened so fast that it blurs, as the chip does at high speed. */
  blur?: boolean;
  /** The row is only being read: nothing is shaken out of the rows next to it. */
  quiet?: boolean;
  pale?: (row: number, col: number) => boolean;
}

const STRIKE_FADE = 0.15;
const SWEEP = 0.45;

/** Rows of cells with one row being opened: the flash, the shove, the droplets and the refresh. */
function hammered(s: Stage, g: Grid, spec: Hammer, t: number): void {
  const { ctx } = s;
  const u = g.ch / 30;
  const gw = g.cw * g.cols;
  substrate(s, g.x, g.y, gw, g.ch * g.rows, g.cols, g.cw);

  let n = 0;
  while (n < spec.strikes.length && spec.strikes[n] <= t) n++;
  const since = n > 0 ? t - spec.strikes[n - 1] : Infinity;
  const isHot = t >= spec.hotFrom && t < spec.hotUntil;
  const k = !isHot || n === 0 ? 0 : s.reduced ? (since < 0.16 ? 0.5 : 0.15) : Math.exp(-since / STRIKE_FADE);
  let heat = 0;
  for (let i = Math.max(0, n - 10); i < n; i++) heat += 0.3 * Math.exp(-(t - spec.strikes[i]) / 0.42);
  heat = isHot ? Math.min(1, heat) : 0;

  for (let r = 0; r < g.rows; r++) {
    const hot = isHot && r === spec.hotRow;
    let dy = 0;
    if (!s.reduced) {
      // The rows next to the open one are shoved away and spring back.
      if (!spec.quiet && r === spec.hotRow + 1) dy += 3.2 * k * u;
      if (!spec.quiet && r === spec.hotRow - 1) dy -= 3.2 * k * u;
      if (hot && spec.blur) dy += (hash(Math.floor(s.clock / 16) + r) - 0.5) * 2.4 * heat * u;
    }
    const squash = hot && !s.reduced ? 0.2 * k : 0;
    for (let c = 0; c < g.cols; c++) {
      const flippedAt = spec.flippedAt?.(r, c) ?? null;
      const flipped = flippedAt !== null && t >= flippedAt;
      const h = g.ch * (1 - squash);
      well(s, g.x + c * g.cw, g.y + r * g.ch + dy + (g.ch - h) / 2, g.cw, h, {
        level: spec.level(r, c, n, t),
        hot: hot && !flipped ? Math.min(1, k * 0.75 + heat * 0.16) : null,
        flipped,
        flipAge: flipped ? t - flippedAt : undefined,
        line: spec.line?.(r, c) && !flipped,
        pale: spec.pale?.(r, c),
        phase: hash(r * 97 + c) * 6.28,
      });
    }
  }

  const rowY = g.y + spec.hotRow * g.ch;
  if (isHot && n > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (!s.reduced && (k > 0.02 || spec.blur)) {
      // The row opens from one end to the other, with streaks behind.
      const head = g.x + (spec.blur ? ((s.clock * 1.6 * u) % (gw + 160 * u)) - 80 * u : Math.min(1.2, since / 0.17) * gw);
      const a = spec.blur ? 0.5 * heat : 0.9 * k;
      const tail = 150 * u;
      const grad = ctx.createLinearGradient(head - tail, 0, head + 16 * u, 0);
      grad.addColorStop(0, 'rgba(255, 200, 110, 0)');
      grad.addColorStop(0.8, `rgba(255, 226, 170, ${a * 0.55})`);
      grad.addColorStop(1, `rgba(255, 255, 240, ${a})`);
      ctx.fillStyle = grad;
      const left = Math.max(g.x, head - tail);
      const right = Math.min(g.x + gw, head + 16 * u);
      if (right > left) ctx.fillRect(left, rowY + 2, right - left, g.ch - 4);
    }
    // Heat haze: the row glows past its own edges.
    ctx.fillStyle = `rgba(255, 140, 40, ${0.16 * heat})`;
    ctx.fillRect(g.x, rowY - 5 * u, gw, g.ch + 10 * u);
    ctx.restore();
  }

  // Charge shaken out of the rows on either side, leaving away from the open row.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const first = Math.max(0, n - (spec.blur ? 8 : 4));
  for (let i = first; i < n; i++) {
    if (!isHot || spec.quiet) break;
    const age = s.reduced ? 0.16 : t - spec.strikes[i];
    if (age > 0.6) continue;
    const drops = spec.blur ? 3 : 10;
    for (let j = 0; j < drops; j++) {
      const seed = i * 131 + j * 7;
      const up = hash(seed) < 0.5;
      const row = spec.hotRow + (up ? -1 : 1);
      if (row < 0 || row >= g.rows) continue;
      const life = 0.3 + hash(seed + 1) * 0.26;
      if (age > life) continue;
      const x = g.x + hash(seed + 2) * gw;
      const from = g.y + row * g.ch + (up ? g.ch * 0.1 : g.ch * 0.9);
      const y = from + (up ? -1 : 1) * (60 + hash(seed + 3) * 120) * age * u;
      const size = Math.max(2, 3.2 * u);
      const a = 1 - age / life;
      ctx.fillStyle = `rgba(190, 255, 244, ${a})`;
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = `rgba(120, 240, 225, ${a * 0.45})`;
      ctx.fillRect(x + 1, y - (up ? -1 : 1) * size * 1.6, Math.max(1, size - 2), size * 1.6);
    }
  }
  // Sparks where it starts.
  if (isHot && !s.reduced && !spec.blur && since < 0.22) {
    ctx.strokeStyle = `rgba(255, 226, 160, ${1 - since / 0.22})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      const a = (hash(n * 53 + j) - 0.5) * 2.2;
      const v = (250 + hash(n * 59 + j) * 500) * u;
      const px = g.x + 2 + Math.cos(a) * v * since;
      const py = rowY + g.ch / 2 + Math.sin(a) * v * since;
      ctx.moveTo(px, py);
      ctx.lineTo(px - Math.cos(a) * 14 * u, py - Math.sin(a) * 14 * u);
    }
    ctx.stroke();
  }

  // Refresh: a green sweep down the grid while every well fills back up.
  if (spec.sweepAt !== undefined) {
    const p = (t - spec.sweepAt) / SWEEP;
    if (p >= 0 && p <= 1) {
      const top = g.y - 8 * u;
      const height = g.ch * g.rows + 16 * u;
      if (s.reduced) {
        ctx.fillStyle = `rgba(92, 255, 157, ${0.22 * (1 - p)})`;
        ctx.fillRect(g.x, top, gw, height);
      } else {
        const yy = top + p * (height + 60 * u) - 30 * u;
        const band = 60 * u;
        ctx.save();
        ctx.beginPath();
        ctx.rect(g.x - 8 * u, top, gw + 16 * u, height);
        ctx.clip();
        const grad = ctx.createLinearGradient(0, yy - band, 0, yy + 8 * u);
        grad.addColorStop(0, 'rgba(92, 255, 157, 0)');
        grad.addColorStop(0.85, 'rgba(92, 255, 157, 0.38)');
        grad.addColorStop(1, 'rgba(210, 255, 228, 0.85)');
        ctx.fillStyle = grad;
        ctx.fillRect(g.x - 8 * u, yy - band, gw + 16 * u, band + 8 * u);
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

/** How full a well is after a refresh that began at `sweepAt`: it tops up as the sweep passes. */
const refill = (level: number, t: number, sweepAt: number) => mix(level, 1, ease((t - sweepAt - 0.08) / 0.3));

/** Strike times: the first at `from`, then one after each gap. */
function strikeTimes(from: number, gaps: readonly number[]): number[] {
  const out = [from];
  for (const gap of gaps) out.push(out[out.length - 1] + gap);
  return out;
}

const fontSize = (s: Stage, k: number, min: number) => Math.max(min, Math.round(Math.min(s.w, s.h * 1.7) * k));

// --------------------------------------------------------------- the grid

/**
 * Chapter 1 is one small piece of memory, looked at seven times. The same
 * five rows of ten cells, holding the same bits, sit in the same place in
 * every beat, so each picture starts where the one before it ended.
 */
const ROWS = 5;
const COLS = 10;
/** The row that gets opened. */
const HOT = 2;
const DATA: readonly (readonly number[])[] = [
  [1, 0, 1, 1, 1, 0, 1, 1, 0, 1],
  [1, 1, 0, 1, 1, 1, 0, 1, 1, 1],
  [1, 1, 1, 0, 1, 1, 1, 1, 0, 1],
  // The stored word of "why it matters" lives here, in columns 1 to 8.
  [1, ...INTRO_BYTE, 1],
  [0, 1, 1, 1, 0, 1, 1, 1, 1, 0],
];
const BYTE_COL = 1;
/** The cell that flips: a 1, right under the row that gets opened. */
const WEAK = { row: 3, col: BYTE_COL + INTRO_FLIP_BIT };
const isWeak = (row: number, col: number) => row === WEAK.row && col === WEAK.col;
const bit = (row: number, col: number) => DATA[row][col] === 1;
const beside = (row: number) => Math.abs(row - HOT) === 1;

const field = (s: Stage): Grid => gridAt(s, ROWS, COLS, s.h * 0.5, 0.78, 0.54);
const PLAIN = { hotRow: -1, strikes: [] as number[], hotFrom: Infinity, hotUntil: Infinity };
const GREEN = '#5cff9d';
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Row numbers down the left edge, as on the bench. */
function rowNumbers(s: Stage, g: Grid, alpha: number, hot = -1, first = 0): void {
  const size = Math.max(9, g.ch * 0.3);
  const x = g.x - Math.max(6, g.cw * 0.16) - size * 0.5;
  for (let r = 0; r < g.rows; r++) {
    text(s, pad2(first + r), x, g.y + (r + 0.5) * g.ch, size, { align: 'right', font: 'mono', weight: 600, color: r === hot ? AMBER : DIM, alpha });
  }
}

/** A pointer at each end of a row. */
function pointers(s: Stage, g: Grid, row: number, on: boolean): void {
  const { ctx } = s;
  const my = g.y + g.ch * (row + 0.5);
  const a = Math.max(5, g.cw * 0.14);
  const right = g.x + g.cw * g.cols;
  ctx.fillStyle = on ? AMBER : 'rgba(255, 181, 71, 0.22)';
  ctx.beginPath();
  ctx.moveTo(right + a * 2.6, my - a);
  ctx.lineTo(right + a * 1.2, my);
  ctx.lineTo(right + a * 2.6, my + a);
  ctx.fill();
}

/** The countdown to the next refresh: a bar that runs down, above the grid. */
function countdown(s: Stage, g: Grid, left: number, sweeping: boolean, alpha = 1): void {
  const { ctx } = s;
  const fs = fontSize(s, 0.028, 11);
  const y = g.y - fs * 2.3;
  const gw = g.cw * g.cols;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const lw = text(s, sweeping ? 'REFRESH' : 'NEXT REFRESH', g.x, y, fs, { align: 'left', color: sweeping ? GREEN : INK, spacing: 0.14 });
  const bx = g.x + (lw || fs * 8) + fs * 0.7;
  const bw = g.x + gw - bx;
  ctx.fillStyle = '#0a1418';
  ctx.fillRect(bx, y - fs * 0.4, bw, fs * 0.8);
  const fill = sweeping ? 1 : clamp01(left);
  ctx.fillStyle = sweeping || fill >= 0.3 ? GREEN : AMBER;
  if (s.reduced && !sweeping) {
    // Without motion the bar goes down in steps.
    const steps = 8;
    const lit = Math.ceil(fill * steps);
    const sw = (bw - 4) / steps;
    for (let i = 0; i < lit; i++) ctx.fillRect(bx + 2 + i * sw, y - fs * 0.4 + 2, sw - 2, fs * 0.8 - 4);
  } else {
    ctx.fillRect(bx + 2, y - fs * 0.4 + 2, Math.max(0, (bw - 4) * fill), fs * 0.8 - 4);
  }
  ctx.restore();
}

/** Corner brackets around one cell: how the bench marks a bit worth watching. */
function brackets(s: Stage, x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
  const { ctx } = s;
  const m = Math.max(2, w * 0.07);
  const l = w * 0.3;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, w * 0.07);
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of [
    [x - m, y - m, 1, 1],
    [x + w + m, y - m, -1, 1],
    [x - m, y + h + m, 1, -1],
    [x + w + m, y + h + m, -1, -1],
  ]) {
    ctx.moveTo(cx + dx * l, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * l);
  }
  ctx.stroke();
  ctx.restore();
}

/** "1", an arrow, "0": what just happened to the bit. */
function oneToZero(s: Stage, cx: number, cy: number, size: number, pop: number): void {
  const { ctx } = s;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  text(s, '1', -size * 1.1, 0, size, { font: 'mono', weight: 600, color: INK });
  ctx.strokeStyle = C.flip;
  ctx.fillStyle = C.flip;
  ctx.lineWidth = Math.max(2, size * 0.1);
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, 0);
  ctx.lineTo(size * 0.3, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size * 0.55, 0);
  ctx.lineTo(size * 0.2, -size * 0.25);
  ctx.lineTo(size * 0.2, size * 0.25);
  ctx.fill();
  text(s, '0', size * 1.15, 0, size, { font: 'mono', weight: 600, color: C.flip });
  ctx.restore();
}

/** How far a cell sags by itself between two refreshes. Small: the refresh always gets there in time. */
const SAG = 0.2;

// -------------------------------------------------------------- 1: cells

const FILL_AT = (row: number, col: number) => 0.45 + (row + col) * 0.11;
const DIGITS_AT = 2.5;

const cells: Scene = {
  loop: Infinity,
  still: 6,
  soundLoops: 1,
  cues: [
    ...Array.from({ length: 7 }, (_, i) => ({ at: FILL_AT(0, i * 2), play: () => sfx.fill(i), still: i === 0 })),
    { at: DIGITS_AT, play: () => playBlip(660, 0.08) },
  ],
  draw(s, t) {
    const g = field(s);
    hammered(s, g, { ...PLAIN, level: (row, col) => (bit(row, col) ? ease((t - FILL_AT(row, col)) / 0.45) : 0) }, t);
    // What each one holds, written on it.
    const a = clamp01((t - DIGITS_AT) / 0.4);
    if (a > 0) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          text(s, bit(r, c) ? '1' : '0', g.x + (c + 0.5) * g.cw, g.y + (r + 0.5) * g.ch, g.cw * 0.44, {
            font: 'mono',
            weight: 600,
            color: bit(r, c) ? '#04231f' : '#7f8a99',
            alpha: a,
          });
        }
      }
    }
    const fs = fontSize(s, 0.03, 12);
    const y = g.y + g.ch * ROWS + fs * 2.1;
    tag(s, 'Full = 1', s.w / 2 - fs * 4.2, y, fs, { alpha: a, color: '#9ff3e6' });
    tag(s, 'Empty = 0', s.w / 2 + fs * 4.6, y, fs, { alpha: a, color: '#c3c8d2' });
  },
};

// --------------------------------------------------------------- 2: rows

/** Two reads: a cell that holds a 1, then one that holds a 0. Each opens its whole row. */
const READS = [
  { row: 2, col: 6, want: 0.5, open: 1.3, shut: 3.3 },
  { row: 0, col: 1, want: 4.5, open: 5.3, shut: 7.3 },
] as const;

const rows: Scene = {
  loop: 8.6,
  still: 2.5,
  soundLoops: 2,
  cues: READS.flatMap((r, i) => [
    { at: r.want, play: () => playBlip(520, 0.05) },
    { at: r.open, play: () => sfx.hit(0.1), still: i === 0 },
    { at: r.open + 0.45, play: () => playBlip(bit(r.row, r.col) ? 880 : 440, 0.09) },
  ]),
  draw(s, t) {
    const g = field(s);
    const read = t < READS[1].want ? READS[0] : READS[1];
    const open = t >= read.open && t < read.shut;
    hammered(s, g, { ...PLAIN, quiet: true, hotRow: read.row, strikes: [read.open], hotFrom: read.open, hotUntil: read.shut, level: (row, col) => (bit(row, col) ? 1 : 0) }, t);
    rowNumbers(s, g, 1, open ? read.row : -1);
    pointers(s, g, read.row, open);

    const fs = fontSize(s, 0.03, 12);
    const wanted = t >= read.want && t < read.shut + 0.5;
    if (wanted) {
      // The one cell that was asked for.
      const x = g.x + read.col * g.cw;
      const y = g.y + read.row * g.ch;
      const pulse = s.reduced ? 1 : 0.7 + 0.3 * Math.sin(s.clock * 0.008);
      brackets(s, x + g.cw * 0.06, y + g.ch * 0.06, g.cw * 0.88, g.ch * 0.88, '#ffffff', open ? 1 : pulse);
    }
    const top = g.y - fs * 2;
    if (open) tag(s, `Row ${pad2(read.row)} is open`, s.w / 2, top, fs, { color: AMBER });
    else if (wanted && t < read.open) tag(s, 'Read this one cell', s.w / 2, top, fs);
    else if (t < READS[0].want) tag(s, 'Cells sit in rows', s.w / 2, top, fs, { alpha: clamp01(t / 0.3) });
    // What came back.
    const got = clamp01((t - read.open - 0.45) / 0.2);
    if (open && got > 0) {
      const value = bit(read.row, read.col) ? '1' : '0';
      const y = g.y + g.ch * ROWS + fs * 2.1;
      text(s, 'READ', s.w / 2 - fs * 1.1, y, fs, { color: DIM, spacing: 0.14, align: 'right', alpha: got });
      text(s, value, s.w / 2 + fs * 0.2, y, fs * 1.9, { font: 'mono', weight: 600, color: AMBER, alpha: got, align: 'left' });
    }
  },
};

// --------------------------------------------------------------- 3: leak

const LEAK_FLOOR = 0.36;
const leakLevel = (row: number, col: number, t: number) => LEAK_FLOOR + (1 - LEAK_FLOOR) * Math.exp(-Math.max(0, t - 0.4) / (1.7 + hash(row * 50 + col) * 1.1));

const leak: Scene = {
  loop: Infinity,
  still: 4.5,
  soundLoops: 1,
  cues: [0.6, 1.5, 2.5, 3.6, 4.8].map((at, i) => ({ at, play: () => sfx.leak(0.6), still: i === 0 })),
  draw(s, t) {
    const { ctx } = s;
    const g = field(s);
    hammered(s, g, { ...PLAIN, level: (row, col) => (bit(row, col) ? leakLevel(row, col, t) : 0) }, t);
    rowNumbers(s, g, 1);
    // Drops of charge, falling away from every full cell.
    if (!s.reduced && t > 0.4) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const size = Math.max(2, g.cw * 0.07);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (!bit(r, c)) continue;
          const period = 0.9 + hash(r * 31 + c * 7) * 1.3;
          const age = (t + hash(r * 13 + c * 5) * period) % period;
          if (age > 0.5) continue;
          const x = g.x + (c + 0.25 + hash(r * 3 + c * 11 + Math.floor(t / period)) * 0.5) * g.cw;
          const y = g.y + (r + 0.94) * g.ch + age * g.ch * 0.9;
          ctx.fillStyle = `rgba(170, 250, 238, ${0.9 * (1 - age / 0.5)})`;
          ctx.fillRect(x, y, size, size * 1.6);
        }
      }
      ctx.restore();
    }
    const fs = fontSize(s, 0.03, 12);
    tag(s, 'Nothing is touching them', s.w / 2, g.y - fs * 2, fs, { alpha: clamp01(t / 0.3) });
    const low = clamp01((t - 2.6) / 0.4);
    tag(s, 'Leaking', s.w / 2, g.y + g.ch * ROWS + fs * 2.1, fs, { alpha: low, color: '#9ff3e6' });
  },
};

// ------------------------------------------------------------ 4: refresh

const REFRESH_EVERY = 3.4;
const FIRST_REFRESH = 1.0;
const refreshAt = (k: number) => FIRST_REFRESH + k * REFRESH_EVERY;

const refresh: Scene = {
  loop: Infinity,
  still: refreshAt(0) + 0.3,
  soundLoops: 1,
  cues: Array.from({ length: 6 }, (_, k) => ({ at: refreshAt(k), play: () => sfx.refresh(), still: k === 0 })),
  draw(s, t) {
    const g = field(s);
    const k = Math.floor((t - FIRST_REFRESH) / REFRESH_EVERY);
    const since = k < 0 ? Infinity : t - refreshAt(k);
    const level = (row: number, col: number) => {
      if (!bit(row, col)) return 0;
      // It arrives as the last beat left it: sagging, with nothing to save it.
      if (k < 0) return leakLevel(row, col, 8);
      const before = k === 0 ? leakLevel(row, col, 8) : 1 - SAG;
      if (since < 0.5) return refill(before, t, refreshAt(k));
      return 1 - SAG * ((since - 0.5) / (REFRESH_EVERY - 0.5));
    };
    hammered(s, g, { ...PLAIN, level, sweepAt: k < 0 ? undefined : refreshAt(k) }, t);
    rowNumbers(s, g, 1);
    countdown(s, g, k < 0 ? 1 - t / FIRST_REFRESH : 1 - since / REFRESH_EVERY, since < SWEEP + 0.25);
    const fs = fontSize(s, 0.03, 12);
    const y = g.y + g.ch * ROWS + fs * 2.1;
    if (k >= 0) {
      const n = k + 1;
      tag(s, n === 1 ? 'Refreshed once' : `Refreshed ${n} times`, s.w / 2, y, fs, { color: GREEN });
      text(s, 'real chips: about 16 times a second', s.w / 2, Math.min(y + fs * 1.6, s.h - fs * 0.75), Math.max(10, fs * 0.72), { font: 'mono', weight: 500, color: DIM, alpha: clamp01((t - refreshAt(0) - 0.8) / 0.4) });
    }
  },
};

// --------------------------------------------------------------- 5: flaw

const FLAW_EVERY = 6.4;
const FLAW_OPEN = 1.3;
const FLAW_SHUT = 2.4;
const FLAW_REFRESH = 4.7;
const FLAW_DIP = 0.12;

const flaw: Scene = {
  loop: Infinity,
  still: FLAW_OPEN + 0.7,
  soundLoops: 1,
  cues: Array.from({ length: 4 }, (_, k) => [
    {
      at: k * FLAW_EVERY + FLAW_OPEN,
      play: () => {
        sfx.hit(0.15);
        sfx.leak(0.9);
      },
      still: k === 0,
    },
    { at: k * FLAW_EVERY + FLAW_REFRESH, play: () => sfx.refresh() },
  ]).flat(),
  draw(s, t) {
    const g = field(s);
    const round = Math.floor(t / FLAW_EVERY);
    const from = round * FLAW_EVERY;
    const tc = t - from;
    const sweepAt = from + FLAW_REFRESH;
    const opened = tc >= FLAW_OPEN;
    const swept = tc >= FLAW_REFRESH;
    // The refresh keeps going round behind all of this, as it always does.
    const sinceRefresh = swept ? tc - FLAW_REFRESH : tc + (FLAW_EVERY - FLAW_REFRESH);
    const level = (row: number, col: number) => {
      if (!bit(row, col)) return 0;
      const sagged = 1 - SAG * (sinceRefresh / FLAW_EVERY);
      if (swept) return sinceRefresh < 0.5 ? refill(1 - SAG - (beside(row) ? FLAW_DIP : 0), t, sweepAt) : sagged;
      return sagged - (beside(row) && opened ? FLAW_DIP * ease((tc - FLAW_OPEN) / 0.25) : 0);
    };
    const open = tc >= FLAW_OPEN && tc < FLAW_SHUT;
    hammered(s, g, { hotRow: HOT, strikes: [from + FLAW_OPEN], hotFrom: from + FLAW_OPEN, hotUntil: from + FLAW_SHUT, sweepAt, level }, t);
    rowNumbers(s, g, 1, open ? HOT : -1);
    pointers(s, g, HOT, open);
    countdown(s, g, 1 - sinceRefresh / FLAW_EVERY, swept && sinceRefresh < SWEEP + 0.25);
    const fs = fontSize(s, 0.03, 12);
    const y = g.y + g.ch * ROWS + fs * 2.1;
    if (swept) tag(s, 'Refreshed. No harm done.', s.w / 2, y, fs, { color: GREEN, alpha: clamp01((tc - FLAW_REFRESH - 0.3) / 0.3) });
    else if (open) tag(s, `Row ${pad2(HOT)} opened once`, s.w / 2, y, fs, { color: AMBER });
    else if (opened) tag(s, `Rows ${pad2(HOT - 1)} and ${pad2(HOT + 1)} leaked a little`, s.w / 2, y, fs, { color: '#9ff3e6' });
  },
};

// ------------------------------------------------------------- 6: hammer

/** How much each press takes out of the ordinary cells next to the opened row. */
const PRESS_DIP = 0.032;

const hammer: Scene = {
  loop: Infinity,
  still: 0,
  soundLoops: 0,
  cues: [],
  interactive: true,
  draw(s, _t, live) {
    if (!live) return;
    const { race, now } = live;
    const g = field(s);
    const flipped = race.flippedAt !== null;
    const sinceRefresh = now - race.windowStart;
    const refilling = race.refreshes > 0 && sinceRefresh < 0.5;
    const sagged = 1 - 0.1 * (sinceRefresh / RACE.window);
    const weakLevel = (leaked: number) => 1 - leaked * (1 - FLIP_LINE);
    const level = (row: number, col: number) => {
      if (!bit(row, col)) return 0;
      if (isWeak(row, col)) return refilling ? refill(weakLevel(race.before.leaked), now, race.windowStart) : weakLevel(race.leaked);
      if (!beside(row)) return sagged;
      const dip = (opens: number) => Math.min(0.55, opens * PRESS_DIP * (0.8 + hash(row * 50 + col) * 0.4));
      return refilling ? refill(0.9 - dip(race.before.opens), now, race.windowStart) : sagged - dip(race.opensThisWindow);
    };
    const last = race.opens.length ? race.opens[race.opens.length - 1] : -Infinity;
    hammered(
      s,
      g,
      {
        hotRow: HOT,
        strikes: race.opens,
        hotFrom: last,
        hotUntil: last + 0.45,
        sweepAt: race.refreshes > 0 ? race.windowStart : undefined,
        level,
        flippedAt: (row, col) => (isWeak(row, col) ? race.flippedAt : null),
        line: isWeak,
      },
      now,
    );
    rowNumbers(s, g, 1, HOT);
    pointers(s, g, HOT, true);
    countdown(s, g, race.untilRefresh(now) / RACE.window, race.refreshes > 0 && sinceRefresh < SWEEP + 0.25);

    const wx = g.x + WEAK.col * g.cw;
    const wy = g.y + WEAK.row * g.ch;
    if (!flipped) brackets(s, wx + g.cw * 0.06, wy + g.ch * 0.06, g.cw * 0.88, g.ch * 0.88, '#fff6dd');

    const fs = fontSize(s, 0.03, 12);
    const y = g.y + g.ch * ROWS + fs * 2.1;
    if (flipped) {
      const age = now - (race.flippedAt ?? now);
      oneToZero(s, wx + g.cw / 2, y, fs * 1.7, s.reduced ? 1 : 1 + 0.3 * Math.max(0, 1 - age / 0.2));
      const side = wx + g.cw / 2 > s.w / 2 ? g.x + g.cw * COLS * 0.26 : g.x + g.cw * COLS * 0.74;
      tag(s, 'Nobody touched it', side, y, fs * 0.9, { red: true, alpha: clamp01((age - 0.4) / 0.3) });
      flipBurst(s, wx + g.cw / 2, wy + g.ch / 2, g.cw, age, 7);
    } else if (race.beatenAt !== null && now - race.beatenAt < 1.9) {
      tag(s, 'The refresh got there first', s.w / 2, y, fs, { red: true });
    } else if (race.opensThisWindow > 0) {
      tag(s, `Row ${pad2(HOT)}: opened ${race.opensThisWindow} ${race.opensThisWindow === 1 ? 'time' : 'times'}`, s.w / 2, y, fs, { color: AMBER });
    } else {
      const pulse = s.reduced ? 1 : 0.72 + 0.28 * Math.sin(s.clock * 0.006);
      tag(s, live.touch ? `Tap fast to open row ${pad2(HOT)}` : `Press Space fast to open row ${pad2(HOT)}`, s.w / 2, y, fs, { color: AMBER, alpha: pulse });
    }
  },
};

// ------------------------------------------------------------ 7: matters

const ZOOM_FROM = 0.5;
const ZOOM_FOR = 1.0;
const WORD_AT = 1.7;
const ADMIN_AT = 3.0;
const TIMELINE_AT = (i: number) => ADMIN_AT + 0.9 + i * 0.55;

const matters: Scene = {
  loop: Infinity,
  still: TIMELINE_AT(INTRO_TIMELINE.length) + 1,
  soundLoops: 1,
  cues: [
    { at: ADMIN_AT, play: () => sfx.stamp(), still: true },
    ...INTRO_TIMELINE.map((_, i) => ({ at: TIMELINE_AT(i), play: () => playBlip(520 + i * 90, 0.08) })),
  ],
  draw(s, t) {
    const { ctx } = s;
    const g = field(s);
    const n = INTRO_BYTE.length;
    // The camera closes in on the eight cells around the one that flipped.
    const z = s.reduced ? 1 : ease((t - ZOOM_FROM) / ZOOM_FOR);
    const big = Math.floor(Math.min((s.w * 0.62) / n, s.h * 0.17));
    const k = mix(1, big / g.cw, z);
    const from = { x: g.x + (BYTE_COL + n / 2) * g.cw, y: g.y + (WEAK.row + 0.5) * g.ch };
    const at = { x: mix(from.x, s.w / 2, z), y: mix(from.y, s.h * 0.2, z) };
    const size = g.cw * k;
    const px = (col: number) => at.x + (g.x + col * g.cw - from.x) * k;
    const py = (row: number) => at.y + (g.y + row * g.ch - from.y) * k;
    const inWord = (row: number, col: number) => row === WEAK.row && col >= BYTE_COL && col < BYTE_COL + n;

    ctx.save();
    ctx.globalAlpha = 1 - z;
    if (z < 1) substrate(s, px(0), py(0), size * COLS, size * ROWS, COLS, size);
    ctx.globalAlpha = z;
    if (z > 0) substrate(s, px(BYTE_COL), py(WEAK.row), size * n, size, n, size);
    ctx.restore();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const mine = inWord(r, c);
        if (!mine && z >= 1) continue;
        ctx.save();
        ctx.globalAlpha = mine ? 1 : 1 - z;
        well(s, px(c), py(r), size, size, { level: bit(r, c) ? 1 : 0, flipped: isWeak(r, c), flipAge: 9, phase: hash(r * 97 + c) * 6.28 });
        ctx.restore();
      }
    }

    const fs = fontSize(s, 0.03, 12);
    const word = clamp01((t - WORD_AT) / 0.3);
    const changed = t >= ADMIN_AT;
    // The word, read out under its cells. The computer has not looked yet.
    const dy = at.y + size * 0.5 + size * 0.36;
    for (let i = 0; i < n; i++) {
      const flippedBit = i === INTRO_FLIP_BIT;
      const value = flippedBit && changed ? 0 : INTRO_BYTE[i];
      text(s, String(value), px(BYTE_COL + i) + size / 2, dy, size * 0.36, {
        font: 'mono',
        weight: 600,
        color: flippedBit && changed ? C.flip : value ? INK : DIM,
        alpha: word,
      });
    }
    tag(s, 'One stored word', s.w / 2, at.y - size * 0.5 - fs * 1.5, fs * 0.9, { alpha: word * z });

    // What the word means to the computer: a paper ticket that changes when the bit does.
    const ty = dy + size * 0.36 + fs * 1.7;
    const label = changed ? '"admin"' : '"guest"';
    const tall = fs * 1.5;
    const pop = s.reduced || !changed ? 1 : 1 + 0.35 * Math.max(0, 1 - (t - ADMIN_AT) / 0.22);
    ctx.save();
    ctx.globalAlpha = word;
    ctx.translate(s.w / 2, ty);
    ctx.rotate(changed ? -0.035 : 0);
    ctx.scale(pop, pop);
    ctx.font = `600 ${tall}px ${MONO}`;
    const tw = (ctx.measureText(`role = ${label}`).width || tall * 8) + tall * 1.2;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(-tw / 2 + 2, -tall * 0.85 + 4, tw, tall * 1.7);
    ctx.fillStyle = '#ece3cc';
    ctx.fillRect(-tw / 2, -tall * 0.85, tw, tall * 1.7);
    if (changed) {
      ctx.strokeStyle = '#c2301c';
      ctx.lineWidth = Math.max(2, tall * 0.12);
      ctx.strokeRect(-tw / 2 + 3, -tall * 0.85 + 3, tw - 6, tall * 1.7 - 6);
    }
    text(s, `role = ${label}`, 0, tall * 0.04, tall, { font: 'mono', weight: 600, color: changed ? '#c2301c' : '#1c1a16' });
    ctx.restore();

    // 2014 to today.
    const y = s.h * 0.86;
    const x0 = s.w * 0.12;
    const x1 = s.w * 0.88;
    const shown = clamp01((t - TIMELINE_AT(0) + 0.4) / (TIMELINE_AT(INTRO_TIMELINE.length - 1) - TIMELINE_AT(0) + 0.4));
    ctx.fillStyle = 'rgba(241, 234, 214, 0.35)';
    ctx.fillRect(x0, y - 1, (x1 - x0) * shown, 2);
    const small = fontSize(s, 0.024, 10);
    INTRO_TIMELINE.forEach((e, i) => {
      const a = clamp01((t - TIMELINE_AT(i)) / 0.25);
      if (a <= 0) return;
      const x = mix(x0, x1, i / (INTRO_TIMELINE.length - 1));
      const lastOne = i === INTRO_TIMELINE.length - 1;
      const pulse = lastOne && !s.reduced ? 1 + 0.35 * (0.5 + 0.5 * Math.sin(s.clock * 0.005)) : 1;
      ctx.fillStyle = lastOne ? C.flip : AMBER;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(4, small * 0.42) * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      text(s, e.year, x, y - small * 1.5, small * 1.25, { font: 'mono', weight: 600, alpha: a });
      text(s, e.label.toUpperCase(), x, y + small * 1.6, small, { color: lastOne ? '#ff8fb5' : '#c9c2ae', alpha: a, spacing: 0.1 });
    });
  },
};

// ------------------------------------------------------- the chip package

const FIRST_CHIP = CHIPS[ATTACK_LEVELS[0].id];

interface Pkg {
  x: number;
  y: number;
  w: number;
  h: number;
}

const pkgAt = (cx: number, cy: number, w: number): Pkg => ({ x: cx - w / 2, y: cy - (w * 0.6) / 2, w, h: w * 0.6 });
const mixPkg = (a: Pkg, b: Pkg, k: number): Pkg => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k) });
/** The opening in the package that the die sits in. */
const cavity = (p: Pkg) => ({ x: p.x + p.w * 0.1, y: p.y + p.h * 0.21, w: p.w * 0.8, h: p.h * 0.68 });

/** The die in its cavity: five rows of ten, every cell full, as a chip arrives on the bench. */
function dieIn(p: Pkg): Grid {
  const c = cavity(p);
  const cw = Math.floor(Math.min((c.w * 0.92) / COLS, (c.h * 0.9) / ROWS));
  return { x: Math.round(c.x + (c.w - cw * COLS) / 2), y: Math.round(c.y + (c.h - cw * ROWS) / 2), cw, ch: cw, rows: ROWS, cols: COLS };
}

/** A memory chip as it sits on the bench: a black package, gold pins, the maker's name etched on it. */
function pkgBody(s: Stage, p: Pkg): void {
  const { ctx } = s;
  const pins = 14;
  const pw = p.w * 0.032;
  const ph = p.h * 0.075;
  ctx.fillStyle = '#c9a44a';
  for (let i = 0; i < pins; i++) {
    const x = p.x + p.w * 0.06 + (i * (p.w * 0.88 - pw)) / (pins - 1);
    ctx.fillRect(x, p.y - ph * 0.7, pw, ph);
    ctx.fillRect(x, p.y + p.h - ph * 0.3, pw, ph);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  rounded(ctx, p.x + 3, p.y + p.h * 0.05, p.w, p.h, p.w * 0.02);
  ctx.fill();
  const grad = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
  grad.addColorStop(0, '#2a2c33');
  grad.addColorStop(0.35, '#15161a');
  grad.addColorStop(1, '#0d0e11');
  ctx.fillStyle = grad;
  rounded(ctx, p.x, p.y, p.w, p.h, p.w * 0.02);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(p.x + p.w * 0.02, p.y + 1, p.w * 0.96, 1.5);
  // The etch along the top edge, as on the bench.
  const size = Math.max(7, p.h * 0.075);
  const ey = p.y + p.h * 0.12;
  text(s, `${VENDOR.mark.toUpperCase()}  ${FIRST_CHIP.code} ${FIRST_CHIP.name}`, p.x + p.w * 0.07, ey, size, { align: 'left', color: '#c3c8d2', spacing: 0.14 });
  text(s, 'VAULT GRADE', p.x + p.w * 0.93, ey, size * 0.85, { align: 'right', color: '#8f95a0', spacing: 0.14 });
  const c = cavity(p);
  ctx.fillStyle = '#050608';
  rounded(ctx, c.x, c.y, c.w, c.h, 3);
  ctx.fill();
}

/** The lid over the die. `on` runs from 1, shut, to 0, lifted away. */
function pkgLid(s: Stage, p: Pkg, on: number): void {
  if (on <= 0.01) return;
  const { ctx } = s;
  const c = cavity(p);
  const lift = (1 - on) * p.h * 0.5;
  ctx.save();
  ctx.globalAlpha *= clamp01(on * 1.4);
  ctx.translate(0, -lift);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  rounded(ctx, c.x + 2, c.y + 4 + lift * 0.5, c.w, c.h, 4);
  ctx.fill();
  const grad = ctx.createLinearGradient(0, c.y, 0, c.y + c.h);
  grad.addColorStop(0, '#a9aeb6');
  grad.addColorStop(0.55, '#7d838c');
  grad.addColorStop(1, '#5d626a');
  ctx.fillStyle = grad;
  rounded(ctx, c.x, c.y, c.w, c.h, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  for (let x = c.x + 3; x < c.x + c.w - 2; x += 4) ctx.fillRect(x, c.y + 2, 1, c.h - 4);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.fillRect(c.x + 3, c.y + 1, c.w - 6, 1.5);
  text(s, VENDOR.mark.toUpperCase(), c.x + c.w / 2, c.y + c.h * 0.4, c.h * 0.26, { color: 'rgba(20, 22, 26, 0.72)', spacing: 0.22 });
  text(s, 'MEMORY SYSTEMS', c.x + c.w / 2, c.y + c.h * 0.64, c.h * 0.1, { color: 'rgba(20, 22, 26, 0.6)', spacing: 0.3 });
  ctx.restore();
}

/** The maker's promise, stuck on the lid. `age` is seconds since it was slapped on. */
function sticker(s: Stage, p: Pkg, age: number, lidOn = 1): void {
  if (age < 0 || lidOn <= 0.01) return;
  const { ctx } = s;
  const c = cavity(p);
  const slap = s.reduced ? 1 : 1 + 0.6 * Math.max(0, 1 - age / 0.16);
  const size = c.h * 0.13;
  const lift = (1 - lidOn) * p.h * 0.5;
  ctx.save();
  ctx.globalAlpha *= clamp01(lidOn * 1.4);
  ctx.translate(c.x + c.w * 0.7, c.y + c.h * 0.74 - lift);
  ctx.rotate(-0.1);
  ctx.scale(slap, slap);
  ctx.font = `700 ${size}px ${LEGEND}`;
  const bw = size * 11.4;
  const bh = size * 3.1;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(-bw / 2 + 2, -bh / 2 + 3, bw, bh);
  ctx.fillStyle = '#f2c230';
  ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
  ctx.strokeStyle = '#1c1a16';
  ctx.lineWidth = Math.max(1, size * 0.1);
  ctx.strokeRect(-bw / 2 + size * 0.2, -bh / 2 + size * 0.2, bw - size * 0.4, bh - size * 0.4);
  text(s, 'VAULT GRADE', 0, -size * 0.62, size * 0.82, { color: '#1c1a16', spacing: 0.2 });
  text(s, 'CANNOT BE HAMMERED', 0, size * 0.62, size, { color: '#1c1a16', spacing: 0.08 });
  ctx.restore();
}

/** Where the chip sits in each picture of chapter 2. */
const pkgCentre = (s: Stage): Pkg => pkgAt(s.w / 2, s.h * 0.44, Math.min(s.w * 0.6, s.h * 0.98));
const pkgOnBench = (s: Stage): Pkg => pkgAt(s.w * 0.27, s.h * 0.48, Math.min(s.w * 0.44, s.h * 0.7));
const pkgOpen = (s: Stage): Pkg => pkgAt(s.w / 2, s.h * 0.5, Math.min(s.w * 0.76, s.h * 1.0));

// ------------------------------------------------------------- 8: vendor

const STICKER_AT = 1.2;

const vendor: Scene = {
  loop: Infinity,
  still: 4,
  soundLoops: 1,
  cues: [
    { at: 0.42, play: () => sfx.seat() },
    { at: STICKER_AT, play: () => sfx.stamp(), still: true },
  ],
  draw(s, t) {
    const { ctx } = s;
    const p = pkgCentre(s);
    // It drops in from above and lands.
    const fall = s.reduced ? 0 : (1 - ease(t / 0.42)) * -(p.y + p.h + 20);
    const land = s.reduced ? 0 : Math.max(0, 1 - Math.abs(t - 0.46) / 0.1) * p.h * 0.02;
    ctx.save();
    ctx.translate(0, fall + land);
    pkgBody(s, p);
    pkgLid(s, p, 1);
    sticker(s, p, t - STICKER_AT);
    ctx.restore();
    const fs = fontSize(s, 0.034, 13);
    const y = p.y + p.h + (s.h - p.y - p.h) * 0.52;
    const a = clamp01((t - STICKER_AT - 0.5) / 0.4);
    text(s, '"Our chips cannot be hammered."', s.w / 2, y - fs * 0.2, fs, { font: 'mono', weight: 600, alpha: a });
    text(s, VENDOR.full.toUpperCase(), s.w / 2, y + fs * 1.25, fs * 0.68, { color: DIM, spacing: 0.2, alpha: a });
  },
};

// ---------------------------------------------------------------- 9: lab

const ORDER_AT = 0.6;
const ORDER_LINES = [
  ['FROM', 'a customer'],
  ['PART', `${VENDOR.mark} ${FIRST_CHIP.code} ${FIRST_CHIP.name}`],
  ['CLAIM', 'cannot be hammered'],
  ['JOB', 'find out if that is true'],
] as const;
const LINE_AT = (i: number) => ORDER_AT + 0.7 + i * 0.42;
const PAID_AT = LINE_AT(ORDER_LINES.length) + 0.3;

/** The work order: a sheet of the lab's own paper. `shown` runs from 0, off the bench, to 1. */
function workOrder(s: Stage, shown: number, t: number, stampAt: number, stampWord: string, stampColor: string): void {
  if (shown <= 0.01) return;
  const { ctx } = s;
  const w = Math.min(s.w * 0.44, s.h * 0.86);
  const h = Math.min(s.h * 0.8, w * 1.12);
  const cx = mix(s.w + w, s.w * 0.74, shown);
  const cy = s.h * 0.5;
  const u = w / 18;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.025);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(-w / 2 + 4, -h / 2 + 6, w, h);
  ctx.fillStyle = '#ece3cc';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = 'rgba(28, 26, 22, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-w / 2 + u * 0.6, -h / 2 + u * 0.6, w - u * 1.2, h - u * 1.2);
  const left = -w / 2 + u * 1.4;
  let y = -h / 2 + u * 2.3;
  text(s, LAB.full.toUpperCase(), left, y, u * 1.35, { align: 'left', color: '#1c1a16', spacing: 0.12 });
  y += u * 1.7;
  text(s, 'WORK ORDER 0001', left, y, u * 0.95, { align: 'left', color: '#6b6453', spacing: 0.16 });
  ctx.fillStyle = 'rgba(28, 26, 22, 0.5)';
  ctx.fillRect(left, y + u * 0.9, w - u * 2.8, 1.5);
  y += u * 2.5;
  ORDER_LINES.forEach(([key, value], i) => {
    const a = clamp01((t - LINE_AT(i)) / 0.2);
    text(s, key, left, y, u * 0.82, { align: 'left', color: '#6b6453', spacing: 0.16, alpha: a });
    text(s, value, left, y + u * 1.15, u * 0.98, { align: 'left', font: 'mono', weight: 600, color: '#1c1a16', alpha: a });
    y += u * 2.75;
  });
  // The stamp.
  const age = t - stampAt;
  if (age >= 0) {
    const slap = s.reduced ? 1 : 1 + 0.7 * Math.max(0, 1 - age / 0.14);
    ctx.save();
    ctx.translate(w * 0.27, -h * 0.17);
    ctx.rotate(-0.2);
    ctx.scale(slap, slap);
    const size = u * 1.7;
    ctx.font = `700 ${size}px ${LEGEND}`;
    const sw = (ctx.measureText(stampWord).width || stampWord.length * size * 0.6) + stampWord.length * size * 0.2 + size * 0.9;
    ctx.strokeStyle = stampColor;
    ctx.lineWidth = Math.max(2, size * 0.14);
    ctx.strokeRect(-sw / 2, -size * 0.85, sw, size * 1.7);
    text(s, stampWord, 0, size * 0.05, size, { color: stampColor, spacing: 0.2 });
    ctx.restore();
  }
  ctx.restore();
}

const lab: Scene = {
  loop: Infinity,
  still: PAID_AT + 1,
  soundLoops: 1,
  cues: [
    { at: ORDER_AT, play: () => sfx.key() },
    ...ORDER_LINES.map((_, i) => ({ at: LINE_AT(i), play: () => playBlip(600, 0.04) })),
    { at: PAID_AT, play: () => sfx.stamp(), still: true },
  ],
  draw(s, t) {
    // The chip is where the last picture left it, then it is set down to one side.
    const k = s.reduced ? 1 : ease((t - 0.15) / 0.6);
    const p = mixPkg(pkgCentre(s), pkgOnBench(s), k);
    pkgBody(s, p);
    pkgLid(s, p, 1);
    sticker(s, p, 9);
    const fs = fontSize(s, 0.028, 11);
    tag(s, `${LAB.full}: bench 4`, p.x + p.w / 2, p.y + p.h + fs * 2.4, fs * 0.9, { alpha: clamp01((t - 0.9) / 0.3) });
    workOrder(s, s.reduced ? 1 : ease((t - ORDER_AT) / 0.5), t, PAID_AT, 'PAID', '#1d6b4a');
  },
};

// ----------------------------------------------------------- 10: contract

/** The lock bit, in the row under the one the player may open: rows 05 and 06, as on contract 01. */
const LOCK = { row: 3, col: 2 };
const FIRST_ROW = 3;
const isLock = (row: number, col: number) => row === LOCK.row && col === LOCK.col;
const LID_AT = 0.8;
const LOCK_AT = 1.9;
const LIMITS_AT = 2.7;
const HAMMER_AT = 3.6;
const JOB_STRIKES = strikeTimes(HAMMER_AT, Array.from({ length: 17 }, () => 0.1));
const JOB_FLIP = JOB_STRIKES[JOB_STRIKES.length - 1];
const CLOSED_AT = JOB_FLIP + 0.6;

/** The chip with its lid off and its lock bit marked. Shared by the last two pictures. */
function openChip(s: Stage, p: Pkg, t: number, spec: Partial<Hammer> & { lockShown: number; limits: number }): Grid {
  const { ctx } = s;
  pkgBody(s, p);
  const g = dieIn(p);
  hammered(
    s,
    g,
    {
      ...PLAIN,
      level: () => 1,
      pale: isLock,
      line: (row, col) => isLock(row, col) && spec.lockShown > 0,
      ...spec,
    },
    t,
  );
  const lx = g.x + LOCK.col * g.cw;
  const ly = g.y + LOCK.row * g.ch;
  const flippedAt = spec.flippedAt?.(LOCK.row, LOCK.col) ?? null;
  const flipped = flippedAt !== null && t >= flippedAt;
  brackets(s, lx + g.cw * 0.06, ly + g.ch * 0.06, g.cw * 0.88, g.ch * 0.88, flipped ? C.flip : '#fff6dd', spec.lockShown);
  if (spec.limits > 0) {
    // Its row is off limits: hatched, with a bar across it.
    const x0 = g.x + (LOCK.col + 1.2) * g.cw;
    const x1 = g.x + g.cols * g.cw;
    ctx.save();
    ctx.globalAlpha = spec.limits;
    ctx.beginPath();
    ctx.rect(x0, ly + 2, x1 - x0, g.ch - 4);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 70, 50, 0.55)';
    ctx.lineWidth = Math.max(2, g.ch * 0.1);
    ctx.beginPath();
    for (let x = x0 - g.ch; x < x1; x += g.ch * 0.5) {
      ctx.moveTo(x, ly + g.ch);
      ctx.lineTo(x + g.ch, ly);
    }
    ctx.stroke();
    ctx.restore();
    tag(s, 'Off limits', (x0 + x1) / 2, ly + g.ch / 2, Math.max(9, g.ch * 0.42), { red: true, alpha: spec.limits });
  }
  rowNumbers(s, g, 1, spec.hotRow ?? -1, FIRST_ROW);
  return g;
}

const contract: Scene = {
  loop: Infinity,
  still: CLOSED_AT + 1,
  soundLoops: 1,
  cues: [
    { at: LID_AT, play: () => sfx.seat() },
    { at: LOCK_AT, play: () => playBlip(880, 0.09) },
    { at: LIMITS_AT, play: () => playBlip(330, 0.12) },
    ...JOB_STRIKES.slice(0, -1)
      .filter((_, i) => i % 2 === 0)
      .map((at, i) => ({ at, play: () => sfx.hit((i * 2) / JOB_STRIKES.length) })),
    { at: JOB_FLIP, play: () => sfx.flip() },
    { at: CLOSED_AT, play: () => sfx.stamp(), still: true },
  ],
  draw(s, t) {
    const { ctx } = s;
    // The work order goes back in its tray and the chip is pulled to the middle of the bench.
    const k = s.reduced ? 1 : ease(t / 0.6);
    const p = mixPkg(pkgOnBench(s), pkgOpen(s), k);
    workOrder(s, s.reduced ? 0 : 1 - ease(t / 0.45), 99, 0, 'PAID', '#1d6b4a');
    const lid = s.reduced ? 0 : 1 - ease((t - LID_AT) / 0.6);
    const hammering = t >= HAMMER_AT && t < JOB_FLIP + 0.4;
    const g = openChip(s, p, t, {
      lockShown: clamp01((t - LOCK_AT) / 0.25),
      limits: clamp01((t - LIMITS_AT) / 0.25),
      hotRow: HOT,
      strikes: JOB_STRIKES,
      hotFrom: HAMMER_AT,
      hotUntil: JOB_FLIP + 0.4,
      blur: true,
      level: (row, col, n) => {
        if (isLock(row, col)) return 1 - (n / JOB_STRIKES.length) * (1 - FLIP_LINE);
        return beside(row) ? 1 - n * (0.014 + hash(row * 50 + col) * 0.004) : 1;
      },
      flippedAt: (row, col) => (isLock(row, col) ? JOB_FLIP : null),
    });
    pkgLid(s, p, lid);
    sticker(s, p, 9, lid);
    pointers(s, g, HOT, hammering);

    const fs = fontSize(s, 0.03, 12);
    const top = Math.max(fs * 1.1, p.y - fs * 1.5);
    if (t >= JOB_FLIP) tag(s, 'The lock bit flipped', s.w / 2, top, fs, { color: '#ff8fb5' });
    else if (t >= HAMMER_AT) tag(s, `So hammer row ${pad2(FIRST_ROW + HOT)}, next to it`, s.w / 2, top, fs, { color: AMBER });
    else if (t >= LIMITS_AT) tag(s, `Row ${pad2(FIRST_ROW + LOCK.row)}: you may not open it`, s.w / 2, top, fs, { red: true });
    else if (t >= LOCK_AT) tag(s, 'The lock bit', s.w / 2, top, fs, { color: '#fff6dd' });
    flipBurst(s, g.x + (LOCK.col + 0.5) * g.cw, g.y + (LOCK.row + 0.5) * g.ch, g.cw, t - JOB_FLIP, 31);

    // Stamped, as every job is when it is done.
    const age = t - CLOSED_AT;
    if (age >= 0) {
      const slap = s.reduced ? 1 : 1 + 0.7 * Math.max(0, 1 - age / 0.14);
      const size = fontSize(s, 0.046, 16);
      ctx.save();
      ctx.translate(s.w / 2, s.h - size * 1.15);
      ctx.rotate(-0.07);
      ctx.scale(slap, slap);
      ctx.font = `700 ${size}px ${LEGEND}`;
      const word = 'CONTRACT CLOSED';
      const sw = (ctx.measureText(word).width || word.length * size * 0.6) + word.length * size * 0.18 + size * 1.1;
      ctx.fillStyle = 'rgba(5, 10, 9, 0.82)';
      ctx.fillRect(-sw / 2, -size * 0.85, sw, size * 1.7);
      ctx.strokeStyle = GREEN;
      ctx.lineWidth = Math.max(2, size * 0.12);
      ctx.strokeRect(-sw / 2, -size * 0.85, sw, size * 1.7);
      text(s, word, 0, size * 0.05, size, { color: GREEN, spacing: 0.18 });
      ctx.restore();
    }
  },
};

// ------------------------------------------------------------ 11: handler

const handler: Scene = {
  loop: Infinity,
  still: 1,
  soundLoops: 1,
  cues: [{ at: 0.15, play: () => sfx.seat(), still: true }],
  draw(s, t) {
    // Contract 01, on the bench: the same chip, whole again, waiting.
    const p = pkgOpen(s);
    openChip(s, p, t, { lockShown: 1, limits: 0 });
    const fs = fontSize(s, 0.03, 12);
    tag(s, 'Contract 01', s.w / 2, Math.max(fs * 1.1, p.y - fs * 1.5), fs, { red: true, alpha: clamp01(t / 0.3) });
  },
};

export const SCENES: Record<BeatId, Scene> = { cells, rows, leak, refresh, flaw, hammer, matters, vendor, lab, contract, handler };
