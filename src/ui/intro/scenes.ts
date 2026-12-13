import { CELLS_IN_8GB, INTRO_BYTE, INTRO_TIMELINE } from '../../game/intro';
import { CHIPS, VENDOR } from '../../game/story';
import { ATTACK_LEVELS } from '../../levels';
import { C, FLIP_LINE, TEAL, TEAL_DEEP } from '../bench/die';
import { playBlip, sfx } from '../sound';

/**
 * The five pictures of the intro, drawn with the same wells, liquid, strikes
 * and flips as the chip on the bench (the colors and the flip line come
 * straight from the die renderer).
 *
 * Every scene is a pure function of time: nothing is remembered between
 * frames. That makes a still for reduced motion the same code at one fixed
 * moment, and lets a scene loop or be replayed without any cleanup.
 */

export interface Stage {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Wall clock in milliseconds, for the shimmer that never stops. */
  clock: number;
  reduced: boolean;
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
  draw: (s: Stage, t: number) => void;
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
  /** In the row being read: drawn amber. The value is how white the strike has made it, 0 to 1. */
  hot?: number | null;
  flipped?: boolean;
  /** Show the red line the level must reach for the bit to flip. */
  line?: boolean;
  phase?: number;
  /** Seconds since it flipped, for the jolt. */
  flipAge?: number;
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
    ctx.fillStyle = TEAL[shade];
    ctx.fillRect(x + inset, fy, w - inset * 2, fh);
    const deep = Math.min(fh, h * 0.34);
    ctx.fillStyle = TEAL_DEEP[shade];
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
  /** When each read of the hot row lands. */
  strikes: readonly number[];
  /** The row is amber between these times. */
  hotFrom: number;
  hotUntil: number;
  level: (row: number, col: number, strikesSoFar: number, t: number) => number;
  flippedAt?: (row: number, col: number) => number | null;
  line?: (row: number, col: number) => boolean;
  /** When the refresh sweeps the grid, if it does. */
  sweepAt?: number;
  /** Reads so fast that they blur, as the chip does at high speed. */
  blur?: boolean;
}

const STRIKE_FADE = 0.15;
const SWEEP = 0.45;

/** Rows of wells with one row being read: the strike, the shove, the droplets and the refresh. */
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
      // The rows beside the strike are shoved away and spring back.
      if (r === spec.hotRow + 1) dy += 3.2 * k * u;
      if (r === spec.hotRow - 1) dy -= 3.2 * k * u;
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
        phase: hash(r * 97 + c) * 6.28,
      });
    }
  }

  const rowY = g.y + spec.hotRow * g.ch;
  if (isHot && n > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (!s.reduced && (k > 0.02 || spec.blur)) {
      // The read travels along the row, with streaks behind it.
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

  // Charge knocked out of the rows on either side, leaving away from the strike.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const first = Math.max(0, n - (spec.blur ? 8 : 4));
  for (let i = first; i < n; i++) {
    if (!isHot) break;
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
  // Sparks where the read lands.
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

// ------------------------------------------------------------ 1: buckets

const FILL_AT = (i: number) => 0.5 + i * 0.3;
const PULL_BACK = 3.5;

const buckets: Scene = {
  loop: Infinity,
  still: 9,
  soundLoops: 1,
  cues: [
    ...INTRO_BYTE.map((bit, i) => ({ at: FILL_AT(i), play: () => sfx.fill(bit ? i : -1), still: i === 0 })),
    { at: PULL_BACK + 0.1, play: () => sfx.power(2) },
  ],
  draw(s, t) {
    const { ctx } = s;
    const back = ease((t - PULL_BACK) / 1.1);
    const n = INTRO_BYTE.length;
    const big = Math.min((s.w * 0.84) / n, s.h * 0.3);
    const size = mix(big, big * 0.66, back);
    const rowW = size * n;
    const x0 = (s.w - rowW) / 2;
    const cy = mix(s.h * 0.4, s.h * 0.17, back);

    // The field behind: thousands more, arriving row by row.
    const cs = Math.max(5, Math.round(s.w / 96));
    const fx = Math.round(s.w * 0.04);
    const fy = Math.round(s.h * 0.4);
    const cols = Math.floor((s.w - fx * 2) / cs);
    const rows = Math.floor((s.h * 0.36) / cs);
    const fieldX = Math.round((s.w - cols * cs) / 2);
    const mark = { row: 2, col: Math.floor(cols / 2) - 4 };
    if (back > 0) {
      const shown = s.reduced ? rows : Math.floor((t - PULL_BACK - 0.2) / 0.035);
      const gap = cs >= 7 ? 1.5 : 1;
      ctx.fillStyle = C.well;
      for (let r = 0; r < Math.min(rows, shown); r++) for (let c = 0; c < cols; c++) ctx.fillRect(fieldX + c * cs, fy + r * cs, cs - gap, cs - gap);
      for (let r = 0; r < Math.min(rows, shown); r++) {
        for (let c = 0; c < cols; c++) {
          const inMark = r === mark.row && c >= mark.col && c < mark.col + n;
          const bit = inMark ? INTRO_BYTE[c - mark.col] === 1 : hash(r * 1009 + c) < 0.5;
          if (!bit) continue;
          const tw = s.reduced ? 0 : Math.sin(s.clock * 0.0011 + hash(r * 31 + c * 17) * 30);
          ctx.fillStyle = tw > 0.985 ? '#dffff8' : TEAL[Math.floor(hash(r * 7 + c * 3) * 11)];
          ctx.fillRect(fieldX + c * cs, fy + r * cs, cs - gap, cs - gap);
        }
      }
      // The eight we started with are eight of these.
      if (shown > mark.row) {
        const mx = fieldX + mark.col * cs;
        const my = fy + mark.row * cs;
        ctx.strokeStyle = `rgba(255, 246, 221, ${0.9 * back})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(mx - 2, my - 2, n * cs + 2.5, cs + 2.5);
        ctx.strokeStyle = `rgba(255, 246, 221, ${0.35 * back})`;
        ctx.beginPath();
        ctx.moveTo(x0, cy + size * 0.95);
        ctx.lineTo(mx - 2, my - 2);
        ctx.moveTo(x0 + rowW, cy + size * 0.95);
        ctx.lineTo(mx + n * cs + 0.5, my - 2);
        ctx.stroke();
      }
      const count = t < PULL_BACK + 0.5 ? 8 : Math.min(CELLS_IN_8GB, Math.round(8 * (CELLS_IN_8GB / 8) ** ease((t - PULL_BACK - 0.5) / 1.8)));
      const fs = fontSize(s, 0.034, 13);
      const by = fy + rows * cs + fs * 1.5;
      tag(s, '8 GB of memory', s.w / 2, by, fs * 0.72, { alpha: back });
      text(s, `${count.toLocaleString('en-US')} buckets`, s.w / 2, by + fs * 1.55, fs, { font: 'mono', weight: 600, color: AMBER, alpha: back });
    }

    for (let i = 0; i < n; i++) {
      const at = FILL_AT(i);
      const level = INTRO_BYTE[i] ? ease((t - at) / 0.4) : 0;
      well(s, x0 + i * size, cy - size / 2, size, size, { level, phase: i * 1.7 });
      const a = clamp01((t - at) / 0.2);
      text(s, String(INTRO_BYTE[i]), x0 + i * size + size / 2, cy + size * 0.5 + size * 0.24, size * 0.36, {
        font: 'mono',
        weight: 600,
        color: INTRO_BYTE[i] ? INK : DIM,
        alpha: a,
      });
    }
  },
};

// ------------------------------------------------------------ 2: disturb

const DISTURB_STRIKES = strikeTimes(0.9, [0.5, 0.45, 0.4, 0.36, 0.32, 0.28, 0.25, 0.22, 0.2, 0.18, 0.17, 0.16, 0.15, 0.15]);
const DISTURB_SWEEP = 6.0;

const disturb: Scene = {
  loop: 7.6,
  still: 4.8,
  soundLoops: 2,
  cues: [
    ...DISTURB_STRIKES.map((at, i) => ({
      at,
      play: () => {
        sfx.hit((i / DISTURB_STRIKES.length) * 0.7);
        sfx.leak(0.8);
      },
      still: i === 0,
    })),
    { at: DISTURB_SWEEP, play: () => sfx.refresh() },
  ],
  draw(s, t) {
    const g = gridAt(s, 3, 10, s.h * 0.5, 0.84, 0.6);
    hammered(
      s,
      g,
      {
        hotRow: 1,
        strikes: DISTURB_STRIKES,
        hotFrom: 0.5,
        hotUntil: DISTURB_SWEEP,
        sweepAt: DISTURB_SWEEP,
        level: (row, col, n, time) => (row === 1 ? 1 : refill(1 - n * (0.034 + hash(row * 50 + col) * 0.008), time, DISTURB_SWEEP)),
      },
      t,
    );
    let n = 0;
    while (n < DISTURB_STRIKES.length && DISTURB_STRIKES[n] <= t) n++;
    const fs = fontSize(s, 0.03, 12);
    const reading = t >= 0.5 && t < DISTURB_SWEEP;
    const reads = n === 1 ? '1 read' : `${n} reads`;
    tag(s, reading ? (n === 0 ? 'Reading this row' : `This row: ${reads}`) : 'Refresh', s.w / 2, g.y - fs * 1.9, fs, {
      alpha: clamp01((t - 0.3) / 0.3),
      color: reading ? AMBER : '#5cff9d',
    });
    tag(s, 'The rows beside it leak', s.w / 2, g.y + g.ch * 3 + fs * 1.9, fs, { alpha: n >= 3 && reading ? clamp01((t - DISTURB_STRIKES[2]) / 0.3) : 0 });
    // A pointer at each end of the row being read.
    const { ctx } = s;
    const my = g.y + g.ch * 1.5;
    const a = Math.max(6, g.cw * 0.16);
    ctx.fillStyle = reading ? AMBER : 'rgba(255, 181, 71, 0.25)';
    ctx.beginPath();
    ctx.moveTo(g.x - a * 2.6, my - a);
    ctx.lineTo(g.x - a * 1.2, my);
    ctx.lineTo(g.x - a * 2.6, my + a);
    ctx.moveTo(g.x + g.cw * 10 + a * 2.6, my - a);
    ctx.lineTo(g.x + g.cw * 10 + a * 1.2, my);
    ctx.lineTo(g.x + g.cw * 10 + a * 2.6, my + a);
    ctx.fill();
  },
};

// --------------------------------------------------------------- 3: flip

const WEAK = { row: 2, col: 6 };
const FLIP_STRIKES = strikeTimes(0.8, Array.from({ length: 17 }, (_, i) => 0.24 - i * 0.006));
const FLIP_AT = FLIP_STRIKES[FLIP_STRIKES.length - 1];
const FLIP_SWEEP = FLIP_AT + 0.9;
const WINDOW_FROM = 0.5;

const flip: Scene = {
  loop: 12,
  still: FLIP_SWEEP + 1.2,
  soundLoops: 1,
  cues: [
    ...FLIP_STRIKES.slice(0, -1).map((at, i) => ({
      at,
      play: () => {
        sfx.hit(i / FLIP_STRIKES.length);
        if (i % 2 === 0) sfx.leak(0.7);
      },
    })),
    { at: FLIP_AT, play: () => sfx.flip(), still: true },
    { at: FLIP_SWEEP, play: () => sfx.refresh() },
  ],
  draw(s, t) {
    const { ctx } = s;
    const g = gridAt(s, 3, 10, s.h * 0.54, 0.84, 0.56);
    const gw = g.cw * g.cols;
    hammered(
      s,
      g,
      {
        hotRow: 1,
        strikes: FLIP_STRIKES,
        hotFrom: 0.5,
        hotUntil: FLIP_SWEEP,
        sweepAt: FLIP_SWEEP,
        // Every neighbor leaks. The weak one has a lower line to reach, drawn in red, and gets there first.
        level: (row, col, n, time) => {
          if (row === 1) return 1;
          const weak = row === WEAK.row && col === WEAK.col;
          const drained = weak ? 1 - (0.8 * n) / FLIP_STRIKES.length : 1 - n * (0.022 + hash(row * 50 + col) * 0.006);
          return refill(drained, time, FLIP_SWEEP);
        },
        flippedAt: (row, col) => (row === WEAK.row && col === WEAK.col ? FLIP_AT : null),
        line: (row, col) => row === WEAK.row && col === WEAK.col,
      },
      t,
    );

    // The countdown to the next refresh.
    const fs = fontSize(s, 0.03, 12);
    const left = clamp01(1 - (t - WINDOW_FROM) / (FLIP_SWEEP - WINDOW_FROM));
    const barY = g.y - fs * 2.5;
    const done = t >= FLIP_SWEEP;
    const lw = text(s, done ? 'REFRESH' : 'NEXT REFRESH IN', g.x, barY, fs, { align: 'left', color: done ? '#5cff9d' : INK, spacing: 0.14 });
    const bx = g.x + (lw || fs * 9) + fs * 0.6;
    const bw = g.x + gw - bx;
    ctx.fillStyle = '#0a1418';
    ctx.fillRect(bx, barY - fs * 0.4, bw, fs * 0.8);
    ctx.fillStyle = done ? '#5cff9d' : left < 0.25 ? AMBER : '#5cff9d';
    ctx.fillRect(bx + 2, barY - fs * 0.4 + 2, Math.max(0, (bw - 4) * (done ? 1 : left)), fs * 0.8 - 4);

    const cx = g.x + (WEAK.col + 0.5) * g.cw;
    const cy = g.y + (WEAK.row + 0.5) * g.ch;
    const below = g.y + g.ch * 3 + fs * 2;
    if (t < FLIP_AT) {
      tag(s, 'A weak bucket', cx, below, fs, { alpha: clamp01((t - 0.4) / 0.3) });
    } else {
      // What just happened to the bit, spelled out: 1, an arrow, 0.
      const big = fs * 1.7;
      const pop = s.reduced ? 1 : 1 + 0.3 * Math.max(0, 1 - (t - FLIP_AT) / 0.2);
      ctx.save();
      ctx.translate(cx, below + fs * 0.2);
      ctx.scale(pop, pop);
      text(s, '1', -big * 1.1, 0, big, { font: 'mono', weight: 600, color: INK });
      ctx.strokeStyle = C.flip;
      ctx.fillStyle = C.flip;
      ctx.lineWidth = Math.max(2, big * 0.1);
      ctx.beginPath();
      ctx.moveTo(-big * 0.5, 0);
      ctx.lineTo(big * 0.3, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(big * 0.55, 0);
      ctx.lineTo(big * 0.2, -big * 0.25);
      ctx.lineTo(big * 0.2, big * 0.25);
      ctx.fill();
      text(s, '0', big * 1.15, 0, big, { font: 'mono', weight: 600, color: C.flip });
      ctx.restore();
      if (t >= FLIP_SWEEP + 0.5) {
        const side = cx > s.w / 2 ? g.x + gw * 0.24 : g.x + gw * 0.76;
        tag(s, 'Too late for this one', side, below + fs * 0.2, fs * 0.9, { alpha: clamp01((t - FLIP_SWEEP - 0.5) / 0.3), red: true });
      }
    }
    flipBurst(s, cx, cy, g.cw, t - FLIP_AT, 7);
  },
};

// --------------------------------------------------------------- 4: real

const REAL_BIT = 2;
const REAL_STRIKES = strikeTimes(1.3, Array.from({ length: 11 }, () => 0.16));
const REAL_FLIP = REAL_STRIKES[REAL_STRIKES.length - 1];
const REAL_SWEEP = REAL_FLIP + 0.75;
const TIMELINE_AT = (i: number) => REAL_SWEEP + 0.9 + i * 0.6;

const real: Scene = {
  loop: Infinity,
  still: TIMELINE_AT(INTRO_TIMELINE.length) + 1,
  soundLoops: 1,
  cues: [
    ...REAL_STRIKES.slice(0, -1).map((at, i) => ({ at, play: () => sfx.hit(i / REAL_STRIKES.length) })),
    { at: REAL_FLIP, play: () => sfx.flip() },
    { at: REAL_FLIP + 0.22, play: () => sfx.stamp(), still: true },
    { at: REAL_SWEEP, play: () => sfx.refresh() },
    ...INTRO_TIMELINE.map((_, i) => ({ at: TIMELINE_AT(i), play: () => playBlip(520 + i * 90, 0.08) })),
  ],
  draw(s, t) {
    const { ctx } = s;
    const n = INTRO_BYTE.length;
    const g = gridAt(s, 2, n, s.h * 0.27, 0.66, 0.4);
    hammered(
      s,
      g,
      {
        hotRow: 0,
        strikes: REAL_STRIKES,
        hotFrom: 0.9,
        hotUntil: REAL_SWEEP,
        sweepAt: REAL_SWEEP,
        level: (row, col, k, time) => {
          if (row === 0) return 1;
          if (!INTRO_BYTE[col]) return 0;
          const drained = col === REAL_BIT ? 1 - (0.8 * k) / REAL_STRIKES.length : 1 - k * 0.028;
          return refill(drained, time, REAL_SWEEP);
        },
        flippedAt: (row, col) => (row === 1 && col === REAL_BIT ? REAL_FLIP : null),
        line: (row, col) => row === 1 && col === REAL_BIT,
      },
      t,
    );
    const flipped = t >= REAL_FLIP;
    const fs = fontSize(s, 0.03, 12);

    // The byte, read out under its buckets.
    const dy = g.y + g.ch * 2 + g.ch * 0.34;
    for (let i = 0; i < n; i++) {
      const bit = i === REAL_BIT && flipped ? 0 : INTRO_BYTE[i];
      text(s, String(bit), g.x + (i + 0.5) * g.cw, dy, g.cw * 0.36, {
        font: 'mono',
        weight: 600,
        color: i === REAL_BIT && flipped ? C.flip : bit ? INK : DIM,
      });
    }
    // Which row is whose.
    const lx = g.x - Math.max(6, g.cw * 0.16) - fs * 0.6;
    text(s, 'READ', lx, g.y + g.ch * 0.5, fs * 0.8, { align: 'right', color: t >= 0.9 && t < REAL_SWEEP ? AMBER : DIM, spacing: 0.14 });
    text(s, 'ROLE', lx, g.y + g.ch * 1.5, fs * 0.8, { align: 'right', color: INK, spacing: 0.14 });

    // What the byte means to the computer: a paper ticket that changes when the bit does.
    const ty = dy + g.cw * 0.36 + fs * 1.6;
    const word = flipped ? '"admin"' : '"guest"';
    const big = fs * 1.5;
    const pop = s.reduced || !flipped ? 1 : 1 + 0.35 * Math.max(0, 1 - (t - REAL_FLIP) / 0.22);
    ctx.save();
    ctx.translate(s.w / 2, ty);
    ctx.rotate(flipped ? -0.035 : 0);
    ctx.scale(pop, pop);
    ctx.font = `600 ${big}px ${MONO}`;
    const tw = (ctx.measureText(`role = ${word}`).width || big * 8) + big * 1.2;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(-tw / 2 + 2, -big * 0.85 + 4, tw, big * 1.7);
    ctx.fillStyle = '#ece3cc';
    ctx.fillRect(-tw / 2, -big * 0.85, tw, big * 1.7);
    if (flipped) {
      ctx.strokeStyle = '#c2301c';
      ctx.lineWidth = Math.max(2, big * 0.12);
      ctx.strokeRect(-tw / 2 + 3, -big * 0.85 + 3, tw - 6, big * 1.7 - 6);
    }
    text(s, `role = ${word}`, 0, big * 0.04, big, { font: 'mono', weight: 600, color: flipped ? '#c2301c' : '#1c1a16' });
    ctx.restore();
    flipBurst(s, g.x + (REAL_BIT + 0.5) * g.cw, g.y + g.ch * 1.5, g.cw, t - REAL_FLIP, 23);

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
      const last = i === INTRO_TIMELINE.length - 1;
      const pulse = last && !s.reduced ? 1 + 0.35 * (0.5 + 0.5 * Math.sin(s.clock * 0.005)) : 1;
      ctx.fillStyle = last ? C.flip : AMBER;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(4, small * 0.42) * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      text(s, e.year, x, y - small * 1.5, small * 1.25, { font: 'mono', weight: 600, alpha: a });
      text(s, e.label.toUpperCase(), x, y + small * 1.6, small, { color: last ? '#ff8fb5' : '#c9c2ae', alpha: a, spacing: 0.1 });
    });
  },
};

// ------------------------------------------------------------- 5: hammer

const BURST = strikeTimes(0.5, Array.from({ length: 30 }, () => 0.085));
const BURST_END = BURST[BURST.length - 1];
const BURST_SWEEP = BURST_END + 0.5;

const hammer: Scene = {
  loop: BURST_SWEEP + 1.3,
  still: BURST_END - 0.02,
  soundLoops: 1,
  cues: [
    ...BURST.filter((_, i) => i % 2 === 0).map((at, i) => ({ at, play: () => sfx.hit((i * 2) / BURST.length), still: i === 0 })),
    { at: BURST_SWEEP, play: () => sfx.refresh() },
  ],
  draw(s, t) {
    const g = gridAt(s, 5, 12, s.h * 0.52, 0.84, 0.66);
    hammered(
      s,
      g,
      {
        hotRow: 2,
        strikes: BURST,
        hotFrom: 0.2,
        hotUntil: BURST_SWEEP,
        sweepAt: BURST_SWEEP,
        blur: true,
        level: (row, col, n, time) => (Math.abs(row - 2) === 1 ? refill(1 - n * (0.02 + hash(row * 50 + col) * 0.004), time, BURST_SWEEP) : 1),
      },
      t,
    );
    const fs = fontSize(s, 0.036, 13);
    const on = t >= 0.2 && t < BURST_SWEEP;
    tag(s, 'Hammering', s.w / 2, g.y - fs * 1.7, fs, { red: on, alpha: clamp01((t - 0.1) / 0.2) });
    // The chip it is all happening on: the first one on the bench.
    const chip = CHIPS[ATTACK_LEVELS[0].id];
    text(s, `${VENDOR.mark.toUpperCase()}  ${chip.code} ${chip.name}`, s.w / 2, g.y + g.ch * 5 + fs * 1.5, fs * 0.8, { color: '#c3c8d2', alpha: 0.8, spacing: 0.2 });
  },
};

export const SCENES: Scene[] = [buckets, disturb, flip, real, hammer];
