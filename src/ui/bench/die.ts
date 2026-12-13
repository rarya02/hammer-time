import type { SimEvent } from '../../sim';
import type { GameController } from '../controller';

/**
 * Draws the bare die: every cell is a well, and its charge is how full the
 * well is. All motion lives here so it can be switched off in one place.
 *
 * Nothing in this file changes the simulation. It reads the controller's sim
 * and the events of each tick, and keeps its own short lived visual state.
 */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  /** 0 droplet (charge), 1 spark (strike), 2 shard (flip) */
  kind: 0 | 1 | 2;
}

interface FlipFx {
  row: number;
  col: number;
  t0: number;
  /** True for the lock bit: it gets the long version. */
  lock: boolean;
  angles: number[];
}

const MAX_PARTICLES = 220;
const STRIKE_MS = 150;
const SWEEP_MS = 420;
const FLIP_MS = 900;
const VAULT_MS = 1300;
/** Above this many ticks a second, single strikes blur into one hot, vibrating row. */
const BLUR_SPEED = 30;

export const C = {
  substrate: '#04080b',
  well: '#0a171b',
  wellRim: '#12313a',
  wellHot: '#3a2206',
  lock: '#fff6dd',
  danger: '#ff5a3c',
  flip: '#ff3d81',
  flipInk: '#1a0510',
  meniscus: 'rgba(222, 255, 248, 0.95)',
};

/** Teal liquid, darker to brighter, for the shimmer. */
export const TEAL = Array.from({ length: 12 }, (_, i) => `hsl(174 68% ${46 + i * 0.55}%)`);
export const TEAL_DEEP = Array.from({ length: 12 }, (_, i) => `hsl(176 74% ${33 + i * 0.45}%)`);

export interface DieGeometry {
  width: number;
  height: number;
  pad: number;
  cellW: number;
  cellH: number;
  gap: number;
}

/**
 * @param maxCellH Caps the row height so the whole bench fits a short
 *   window. Wells never go below 18px (24px on a phone, where a row is also
 *   a touch target), so a level stays readable.
 */
export function dieGeometry(width: number, rows: number, cols: number, maxCellH = 30): DieGeometry {
  const pad = width < 420 ? 6 : 10;
  const cellW = (width - pad * 2) / cols;
  // Wells stay tall enough to read a level, and on a phone tall enough to tap, even when they are narrow.
  const minH = width < 520 ? 24 : 18;
  const cellH = Math.max(minH, Math.min(30, maxCellH, Math.round(cellW * 0.98)));
  const gap = Math.max(1.5, Math.min(4, cellW * 0.16));
  return { width, height: rows * cellH + pad * 2, pad, cellW, cellH, gap };
}

/**
 * How full a well is drawn for a given charge. The scale is set by the lock
 * bit: it is drawn at 20 percent full at the moment it flips, so "the level
 * reaches the red line" is exactly "the bit flips".
 */
export function wellLevel(charge: number, lockThreshold: number): number {
  const drained = (1 - charge) / lockThreshold;
  return Math.max(0.04, Math.min(1, 1 - 0.8 * drained));
}

export const FLIP_LINE = 0.2;

export class DieFx {
  rows: number;
  cols: number;
  strikeAt: Float64Array;
  heat: Float32Array;
  shown: Float32Array;
  phase: Float32Array;
  particles: Particle[] = [];
  sweepAt = -Infinity;
  rowSweeps: { row: number; t0: number }[] = [];
  flips: FlipFx[] = [];
  vaultAt = -Infinity;
  shake = 0;
  /** Set by the owner: ticks per second, so fast runs can blur. */
  speed = 12;
  reduced = false;
  /** Pre-drawn rows of empty wells and glass, for the current size. */
  strips: Strips | null = null;
  /** Reused buffers for batching liquid by shade. */
  batch = {
    shade: Array.from({ length: TEAL.length }, () => [] as number[]),
    deep: Array.from({ length: TEAL_DEEP.length }, () => [] as number[]),
    menisc: [] as number[],
  };

  constructor(rows: number, cols: number) {
    this.rows = rows;
    this.cols = cols;
    this.strikeAt = new Float64Array(rows).fill(-Infinity);
    this.heat = new Float32Array(rows);
    this.shown = new Float32Array(rows * cols).fill(1);
    this.phase = new Float32Array(rows * cols);
    // A fixed pattern, so the shimmer is the same on every visit.
    let s = 1234567;
    for (let i = 0; i < this.phase.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      this.phase[i] = (s / 4294967296) * Math.PI * 2;
    }
  }

  clear(): void {
    this.strikeAt.fill(-Infinity);
    this.heat.fill(0);
    this.particles = [];
    this.sweepAt = -Infinity;
    this.rowSweeps = [];
    this.flips = [];
    this.vaultAt = -Infinity;
    this.shake = 0;
  }

  /** Feed the sim events of one tick. */
  ingest(events: readonly SimEvent[], now: number, lock: { row: number; col: number } | undefined, g: DieGeometry | null): void {
    const blur = this.speed >= BLUR_SPEED;
    for (const e of events) {
      switch (e.type) {
        case 'activate': {
          this.strikeAt[e.row] = now;
          this.heat[e.row] = Math.min(1, this.heat[e.row] + (blur ? 0.5 : 0.3));
          if (this.reduced) break;
          this.shake = Math.min(3.2, this.shake + (blur ? 0.5 : 1.5));
          if (g) this.spawnStrike(e.row, g, blur);
          break;
        }
        case 'defenseRefresh':
          this.rowSweeps.push({ row: e.row, t0: now });
          break;
        case 'fullRefresh':
          this.sweepAt = now;
          break;
        case 'flip': {
          const isLock = !!lock && lock.row === e.row && lock.col === e.col;
          const angles = Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2 + Math.random() * 0.6);
          this.flips.push({ row: e.row, col: e.col, t0: now, lock: isLock, angles });
          if (isLock) this.vaultAt = now + 220;
          if (!this.reduced) {
            this.shake = isLock ? 11 : 5;
            if (g) this.spawnShards(e.row, e.col, g, isLock ? 34 : 14);
          }
          break;
        }
      }
    }
    if (this.rowSweeps.length > 64) this.rowSweeps.splice(0, this.rowSweeps.length - 64);
  }

  private push(p: Particle): void {
    if (this.particles.length < MAX_PARTICLES) this.particles.push(p);
  }

  /** Sparks where the strike lands, and charge knocked out of the rows on either side. */
  private spawnStrike(row: number, g: DieGeometry, blur: boolean): void {
    const y = g.pad + row * g.cellH + g.cellH / 2;
    if (!blur) {
      for (let i = 0; i < 9; i++) {
        const a = (Math.random() - 0.5) * 2.2;
        const v = 0.25 + Math.random() * 0.5;
        this.push({ x: g.pad + 2, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 150 + Math.random() * 120, size: 2, kind: 1 });
      }
    }
    const drops = blur ? 3 : 11;
    for (let i = 0; i < drops; i++) {
      const up = Math.random() < 0.5;
      const nr = up ? row - 1 : row + 1;
      if (nr < 0 || nr >= this.rows) continue;
      const x = g.pad + Math.random() * (g.width - g.pad * 2);
      // Droplets leave through the far side of the neighbor, away from the strike.
      const y0 = g.pad + nr * g.cellH + (up ? g.gap : g.cellH - g.gap);
      this.push({ x, y: y0, vx: (Math.random() - 0.5) * 0.06, vy: (up ? -1 : 1) * (0.06 + Math.random() * 0.12), life: 0, max: 300 + Math.random() * 260, size: g.cellW < 14 ? 2 : 3 + Math.round(Math.random()), kind: 0 });
    }
  }

  private spawnShards(row: number, col: number, g: DieGeometry, n: number): void {
    const x = g.pad + col * g.cellW + g.cellW / 2;
    const y = g.pad + row * g.cellH + g.cellH / 2;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.12 + Math.random() * 0.5;
      this.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 380 + Math.random() * 420, size: 2 + Math.random() * 3, kind: 2 });
    }
  }

  /** Advance decay and particles. */
  step(dt: number): void {
    const k = Math.exp(-dt / 420);
    for (let r = 0; r < this.rows; r++) this.heat[r] *= k;
    this.shake *= Math.exp(-dt / 85);
    if (this.shake < 0.05) this.shake = 0;
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 0) {
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.0006 * dt;
      }
    }
  }

  /** True while the vault opening is still playing. */
  vaultPlaying(now: number): boolean {
    return now - this.vaultAt >= 0 && now - this.vaultAt < VAULT_MS;
  }
}

const snap = (v: number, dpr: number) => Math.round(v * dpr) / dpr;

/** Fill many rectangles grouped by color, so the color is set once per group, not once per cell. */
function fillBatch(ctx: CanvasRenderingContext2D, batches: number[][], colors: readonly string[]): void {
  for (let b = 0; b < batches.length; b++) {
    const rects = batches[b];
    if (rects.length === 0) continue;
    ctx.fillStyle = colors[b];
    for (let i = 0; i < rects.length; i += 4) ctx.fillRect(rects[i], rects[i + 1], rects[i + 2], rects[i + 3]);
  }
}

interface Strips {
  key: string;
  well: CanvasImageSource;
  hot: CanvasImageSource;
  glass: CanvasImageSource | null;
  glassHot: CanvasImageSource | null;
}

/**
 * One row of empty wells, and one row of glass highlights, drawn once for
 * the current size and stretched onto every row each frame. Their content
 * never changes, so there is no reason to draw them cell by cell.
 */
function rowStrips(fx: DieFx, g: DieGeometry, cols: number, dpr: number, showGlass: boolean): Strips {
  const key = `${g.width}|${g.cellH}|${cols}|${dpr}|${showGlass}`;
  if (fx.strips && fx.strips.key === key) return fx.strips;
  const h0 = g.cellH - g.gap;
  const w = g.cellW - g.gap;
  const make = (paint: (c: CanvasRenderingContext2D) => void): CanvasImageSource => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(g.width * dpr));
    canvas.height = Math.max(1, Math.round(h0 * dpr));
    const c = canvas.getContext('2d');
    if (c) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(c);
    }
    return canvas;
  };
  const wells = (bg: string, rim: string) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = bg;
    c.beginPath();
    for (let col = 0; col < cols; col++) c.rect(g.pad + col * g.cellW + g.gap / 2, 0, w, h0);
    c.fill();
    c.fillStyle = rim;
    c.beginPath();
    for (let col = 0; col < cols; col++) c.rect(g.pad + col * g.cellW + g.gap / 2, 0, w, 1);
    c.fill();
  };
  const glass = (alpha: number) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    c.beginPath();
    for (let col = 0; col < cols; col++) c.rect(g.pad + col * g.cellW + g.gap / 2 + 2, 2, Math.max(1.5, w * 0.11), h0 - 4);
    c.fill();
  };
  fx.strips = {
    key,
    well: make(wells(C.well, C.wellRim)),
    hot: make(wells(C.wellHot, '#5a3508')),
    glass: showGlass ? make(glass(0.16)) : null,
    glassHot: showGlass ? make(glass(0.4)) : null,
  };
  return fx.strips;
}

export interface DrawOptions {
  now: number;
  dt: number;
  hoverRow: number | null;
  /** Dim everything a little: used behind the title logo. */
  backdrop?: boolean;
}

export function drawDie(ctx: CanvasRenderingContext2D, c: GameController, fx: DieFx, g: DieGeometry, o: DrawOptions): void {
  const { rows, cols } = c.sim.config;
  const mem = c.sim.memory;
  const { pad, cellW, cellH, gap, width, height } = g;
  const now = o.now;
  const reduced = fx.reduced;
  const pattern = new Set(c.pattern);
  const target = c.target;
  const lockT = target ? c.sim.cell(target.row, target.col).threshold : 0.3;
  const live = c.running;
  const blur = live && fx.speed >= BLUR_SPEED;
  const showGlass = cellW - gap >= 9;

  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = C.substrate;
  ctx.fillRect(0, 0, width, height);
  // Bit lines: faint metal running down the die under the wells.
  ctx.fillStyle = 'rgba(120, 170, 190, 0.06)';
  for (let col = 0; col < cols; col++) ctx.fillRect(pad + col * cellW + cellW / 2 - 0.5, 2, 1, height - 4);

  // Row motion from recent strikes.
  const strike = new Float32Array(rows);
  for (let r = 0; r < rows; r++) {
    const since = now - fx.strikeAt[r];
    strike[r] = since < 0 || since > 900 ? 0 : reduced ? (since < 160 ? 0.5 : 0) : Math.exp(-since / STRIKE_MS);
  }

  const vaultT = (now - fx.vaultAt) / VAULT_MS;
  const vaultOn = !!target && vaultT >= 0 && vaultT < 1;
  const maxDist = Math.hypot(cols, rows * 1.3);
  const dpr = ctx.getTransform().a || 1;
  const strips = rowStrips(fx, g, cols, dpr, showGlass);
  const w = cellW - gap;
  const h0 = cellH - gap;

  // Liquid is collected per shade and filled in a handful of calls, not one per cell.
  const shade = fx.batch.shade;
  const deepB = fx.batch.deep;
  for (const b of shade) b.length = 0;
  for (const b of deepB) b.length = 0;
  const menisc = fx.batch.menisc;
  menisc.length = 0;
  // Drawn after the liquid: twinkles, the vault wave, the lock bit's own pale well.
  const over: (() => void)[] = [];
  const rowY = new Float32Array(rows);
  const rowH = new Float32Array(rows);
  const rowY0 = new Float32Array(rows);

  // Pass 1: every row's wells and liquid.
  for (let r = 0; r < rows; r++) {
    const hot = pattern.has(r);
    const k = strike[r];
    // The struck row squashes. The rows beside it are shoved away and spring back.
    let dy = 0;
    if (!reduced) {
      if (r > 0) dy += 3.2 * strike[r - 1];
      if (r < rows - 1) dy -= 3.2 * strike[r + 1];
      if (hot && blur) dy += (Math.random() - 0.5) * 2.4 * fx.heat[r];
    }
    const squash = reduced ? 0 : hot ? 0.2 * k : 0;
    const y0 = pad + r * cellH + gap / 2 + dy;
    const h = h0 * (1 - squash);
    const y = y0 + (h0 - h) / 2;
    rowY[r] = y;
    rowH[r] = h;
    rowY0[r] = y0;

    // The empty part of every well stays dark, so the level reads at a glance. Drawn once, stretched per row.
    // A row that is not squashed lands on whole device pixels, so the copy needs no resampling.
    if (h === h0) ctx.drawImage(hot ? strips.hot : strips.well, 0, snap(y, dpr), width, h0);
    else ctx.drawImage(hot ? strips.hot : strips.well, 0, y, width, h);

    let hotColor = '';
    if (hot) {
      const white = Math.min(1, k * 0.75 + fx.heat[r] * 0.16);
      hotColor = `rgb(255, ${Math.round(181 + 60 * white)}, ${Math.round(71 + 150 * white)})`;
    }

    for (let col = 0; col < cols; col++) {
      const i = r * cols + col;
      const x = pad + col * cellW + gap / 2;

      if (mem.flipped[i] === 1) {
        ctx.fillStyle = C.flip;
        ctx.fillRect(x, y, w, h);
        // A cross, so a flip never depends on color alone.
        ctx.strokeStyle = C.flipInk;
        ctx.lineWidth = Math.max(1.5, Math.min(3, w / 6));
        const m = Math.max(2, Math.min(w, h) * 0.24);
        ctx.beginPath();
        ctx.moveTo(x + m, y + m);
        ctx.lineTo(x + w - m, y + h - m);
        ctx.moveTo(x + w - m, y + m);
        ctx.lineTo(x + m, y + h - m);
        ctx.stroke();
        fx.shown[i] = 0;
        continue;
      }

      // Ease the drawn level: it drops fast under a strike and fills back smoothly on a refresh.
      const want = hot ? 1 : wellLevel(mem.charge[i], lockT);
      let lvl = fx.shown[i];
      lvl += (want - lvl) * Math.min(1, o.dt / (want < lvl ? 55 : 190));
      if (reduced || Math.abs(want - lvl) < 0.002) lvl = want;
      fx.shown[i] = lvl;

      const fh = Math.max(1.5, (h - 2) * lvl);
      const fy = y + h - 1 - fh;
      if (hot) {
        // A hot row is one color, so it is filled per row below.
        continue;
      }
      const ph = fx.phase[i];
      const isLock = !!target && r === target.row && col === target.col;
      const deep = Math.min(fh, h * 0.34);
      if (isLock) {
        over.push(() => {
          ctx.fillStyle = C.lock;
          ctx.fillRect(x + 1, fy, w - 2, fh);
          ctx.fillStyle = '#d8c690';
          ctx.fillRect(x + 1, y + h - 1 - deep, w - 2, deep);
          if (lvl < 0.985) {
            ctx.fillStyle = C.meniscus;
            ctx.fillRect(x + 1, fy, w - 2, Math.min(2, fh));
          }
        });
      } else {
        const sIdx = reduced ? 6 : Math.round(5.5 + 5.5 * Math.sin(now * 0.0012 + ph));
        shade[sIdx].push(x + 1, fy, w - 2, fh);
        // Deeper liquid toward the bottom of the well.
        deepB[sIdx].push(x + 1, y + h - 1 - deep, w - 2, deep);
        if (lvl < 0.985) menisc.push(x + 1, fy, w - 2, Math.min(2, fh));
        if (!reduced) {
          // Now and then a cell catches the lamp.
          const tw = Math.sin(now * 0.0009 + ph * 5);
          if (tw > 0.985) {
            over.push(() => {
              ctx.fillStyle = `rgba(255, 255, 255, ${(tw - 0.985) * 40})`;
              ctx.fillRect(x + 1, fy, w - 2, Math.min(fh, 3));
            });
          }
        }
      }

      if (vaultOn) {
        // The vault opening: a gold wave rolling out from the lock bit.
        const d = Math.hypot(col - target!.col, (r - target!.row) * 1.3);
        const front = vaultT * (maxDist + 6);
        // Bright at the front of the wave, with gold left glowing behind it for a while.
        const lead = Math.max(0, 1 - Math.abs(d - front) / 2.6);
        const trail = d < front ? Math.max(0, 1 - (front - d) / 14) * 0.55 : 0;
        const glow = Math.max(lead, trail) * (1 - vaultT * 0.5);
        if (glow > 0.02) {
          over.push(() => {
            ctx.fillStyle = `rgba(255, 196, 64, ${Math.min(1, glow * 1.1)})`;
            ctx.fillRect(x, y - 3 * lead, w, h + 6 * lead);
            ctx.fillStyle = `rgba(255, 244, 200, ${lead * 0.8})`;
            ctx.fillRect(x + 1, y + 1 - 3 * lead, w - 2, Math.max(2, h * 0.3));
          });
        }
      }
    }

    if (hot) {
      // A full row of hot liquid with its darker foot, in two fills.
      ctx.fillStyle = hotColor;
      for (let col = 0; col < cols; col++) {
        if (mem.flipped[r * cols + col] !== 1) ctx.fillRect(pad + col * cellW + gap / 2 + 1, y + 1, w - 2, h - 2);
      }
      ctx.fillStyle = 'rgba(190, 96, 8, 0.85)';
      for (let col = 0; col < cols; col++) {
        if (mem.flipped[r * cols + col] !== 1) ctx.fillRect(pad + col * cellW + gap / 2 + 1, y + h - 4, w - 2, 3);
      }
    }
  }

  fillBatch(ctx, shade, TEAL);
  fillBatch(ctx, deepB, TEAL_DEEP);
  if (menisc.length) fillBatch(ctx, [menisc], [C.meniscus]);
  for (const f of over) f();

  // Pass 2: glass, then what happens on top of each row.
  for (let r = 0; r < rows; r++) {
    const hot = pattern.has(r);
    const k = strike[r];
    const y = rowY[r];
    const h = rowH[r];
    if (strips.glass) {
      if (h === h0) ctx.drawImage(hot ? strips.glassHot! : strips.glass, 0, snap(y, dpr), width, h0);
      else ctx.drawImage(hot ? strips.glassHot! : strips.glass, 0, y, width, h);
    }

    if (hot && !reduced && (k > 0.02 || blur)) {
      // The strike travels along the row, with streaks behind it.
      const span = width - pad * 2;
      const since = now - fx.strikeAt[r];
      const head = pad + (blur ? ((now * 1.6) % (span + 160)) - 80 : Math.min(1.2, since / 170) * span);
      ctx.globalCompositeOperation = 'lighter';
      const a = blur ? 0.5 * fx.heat[r] : 0.9 * k;
      const grad = ctx.createLinearGradient(head - 150, 0, head + 16, 0);
      grad.addColorStop(0, 'rgba(255, 200, 110, 0)');
      grad.addColorStop(0.8, `rgba(255, 226, 170, ${a * 0.55})`);
      grad.addColorStop(1, `rgba(255, 255, 240, ${a})`);
      ctx.fillStyle = grad;
      ctx.fillRect(Math.max(pad, head - 150), y - 2, Math.min(166, head + 16 - pad), h + 4);
      ctx.fillStyle = `rgba(255, 236, 190, ${a * 0.7})`;
      for (let s = 0; s < 4; s++) {
        const sx = head - 40 - s * 46 - ((now * 0.5 + s * 37) % 30);
        if (sx > pad && sx < width - pad) ctx.fillRect(sx, y + 2 + ((s * 7) % Math.max(4, h - 6)), 26, 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (hot && fx.heat[r] > 0.04) {
      // Heat haze: the row glows past its own edges.
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 140, 40, ${0.16 * fx.heat[r]})`;
      ctx.fillRect(pad, y - 5, width - pad * 2, h + 10);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (o.hoverRow === r) {
      ctx.strokeStyle = 'rgba(255, 181, 71, 0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(pad - 1, rowY0[r] - 1, width - pad * 2 + 2, h0 + 2);
    }
  }

  // Refresh: a green sweep down the die while every well fills back up.
  for (const s of fx.rowSweeps) {
    const t = (now - s.t0) / SWEEP_MS;
    if (t < 0 || t > 1) continue;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(92, 255, 157, ${0.5 * (1 - t)})`;
    ctx.fillRect(pad, pad + s.row * cellH, width - pad * 2, cellH);
    ctx.globalCompositeOperation = 'source-over';
  }
  {
    const t = (now - fx.sweepAt) / SWEEP_MS;
    if (t >= 0 && t <= 1) {
      ctx.globalCompositeOperation = 'lighter';
      if (reduced) {
        ctx.fillStyle = `rgba(92, 255, 157, ${0.22 * (1 - t)})`;
        ctx.fillRect(0, 0, width, height);
      } else {
        const yy = t * (height + 90) - 45;
        const grad = ctx.createLinearGradient(0, yy - 70, 0, yy + 10);
        grad.addColorStop(0, 'rgba(92, 255, 157, 0)');
        grad.addColorStop(0.85, 'rgba(92, 255, 157, 0.38)');
        grad.addColorStop(1, 'rgba(210, 255, 228, 0.85)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, yy - 70, width, 80);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // The lock bit. Its marks sit in the gaps and the margin, never on a neighbor.
  if (target && target.row < rows && target.col < cols) {
    const i = target.row * cols + target.col;
    const flipped = mem.flipped[i] === 1;
    const x = pad + target.col * cellW + gap / 2;
    const y = pad + target.row * cellH + gap / 2;
    const w = cellW - gap;
    const h = cellH - gap;
    const frac = c.lockFraction();
    // The closer to the line, the faster it beats.
    const beat = reduced ? 1 : 0.6 + 0.4 * Math.sin(now * (0.004 + 0.03 * (1 - frac)));
    if (!flipped) {
      const ly = y + h - 1 - (h - 2) * FLIP_LINE;
      ctx.fillStyle = C.danger;
      ctx.fillRect(x, ly - 1, w, 2);
      if (!live && c.sim.currentTick === 0 && !reduced) {
        // At rest it glows, so nobody has to hunt for it. The glow goes out when a run starts.
        const cx = x + w / 2;
        const cy = y + h / 2;
        const rad = Math.max(cellW, cellH) * 2.1;
        const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
        halo.addColorStop(0, `rgba(255, 246, 221, ${0.34 * beat})`);
        halo.addColorStop(1, 'rgba(255, 246, 221, 0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = halo;
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    const off = Math.max(1.5, gap * 0.5);
    const len = Math.max(4, Math.min(w, h) * 0.42);
    const tense = live && frac < 0.5;
    ctx.strokeStyle = flipped ? C.flip : tense ? `rgba(255, ${Math.round(120 + 126 * frac * 2)}, ${Math.round(80 + 141 * frac * 2)}, ${0.55 + 0.45 * beat})` : C.lock;
    ctx.lineWidth = Math.max(2, Math.min(3, gap * 0.8));
    ctx.lineCap = 'square';
    ctx.beginPath();
    const x0 = x - off;
    const y0 = y - off;
    const x1 = x + w + off;
    const y1 = y + h + off;
    ctx.moveTo(x0, y0 + len);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + len, y0);
    ctx.moveTo(x1 - len, y0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1, y0 + len);
    ctx.moveTo(x1, y1 - len);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 - len, y1);
    ctx.moveTo(x0 + len, y1);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x0, y1 - len);
    ctx.stroke();
    // Sight marks in the die margin, pointing down the column and along the row.
    ctx.fillStyle = flipped ? C.flip : C.lock;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const m = pad - 2;
    ctx.beginPath();
    ctx.moveTo(cx - m * 0.6, 1);
    ctx.lineTo(cx + m * 0.6, 1);
    ctx.lineTo(cx, m);
    ctx.moveTo(cx - m * 0.6, height - 1);
    ctx.lineTo(cx + m * 0.6, height - 1);
    ctx.lineTo(cx, height - m);
    ctx.moveTo(width - 1, cy - m * 0.6);
    ctx.lineTo(width - 1, cy + m * 0.6);
    ctx.lineTo(width - m, cy);
    ctx.fill();
  }

  // Flips: a flash, cracks and a ring.
  for (const f of fx.flips) {
    const t = (now - f.t0) / FLIP_MS;
    if (t < 0 || t > 1) continue;
    const cx = pad + f.col * cellW + cellW / 2;
    const cy = pad + f.row * cellH + cellH / 2;
    const unit = Math.max(cellW, cellH);
    ctx.globalCompositeOperation = 'lighter';
    if (f.lock && t < 0.25) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * (1 - t / 0.25)})`;
      ctx.fillRect(0, 0, width, height);
    }
    if (!reduced) {
      const grow = Math.min(1, t / 0.18);
      ctx.strokeStyle = `rgba(255, 190, 215, ${1 - t})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const a of f.angles) {
        const L = unit * (f.lock ? 3.4 : 1.8) * grow;
        // Each crack kinks once on the way out.
        const mx = cx + Math.cos(a) * L * 0.5 + Math.cos(a + 1.4) * unit * 0.3;
        const my = cy + Math.sin(a) * L * 0.5 + Math.sin(a + 1.4) * unit * 0.3;
        ctx.moveTo(cx, cy);
        ctx.lineTo(mx, my);
        ctx.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - t) * 0.9})`;
    ctx.lineWidth = 3 * (1 - t) + 1;
    ctx.beginPath();
    ctx.arc(cx, cy, unit * (reduced ? 1 : 0.6 + t * (f.lock ? 7 : 3)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }
  fx.flips = fx.flips.filter((f) => now - f.t0 < FLIP_MS);
  fx.rowSweeps = fx.rowSweeps.filter((s) => now - s.t0 < SWEEP_MS);

  // Particles
  if (fx.particles.length) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of fx.particles) {
      const a = 1 - p.life / p.max;
      if (p.kind === 0) {
        // A droplet of charge, with a short tail behind it.
        ctx.fillStyle = `rgba(190, 255, 244, ${a})`;
        ctx.fillRect(p.x, p.y, p.size, p.size);
        ctx.fillStyle = `rgba(120, 240, 225, ${a * 0.45})`;
        ctx.fillRect(p.x + 1, p.y - Math.sign(p.vy) * p.size * 1.6, Math.max(1, p.size - 2), p.size * 1.6);
      } else if (p.kind === 1) {
        ctx.strokeStyle = `rgba(255, 226, 160, ${a})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 22, p.y - p.vy * 22);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255, 110, 170, ${a})`;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  if (!reduced) {
    // The lamp glancing off the die, drifting slowly across it.
    const period = 11000;
    const gx = ((now % period) / period) * (width + 700) - 350;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.transform(1, 0, -0.6, 1, 0, 0);
    const glint = ctx.createLinearGradient(gx, 0, gx + 220, 0);
    glint.addColorStop(0, 'rgba(255, 244, 220, 0)');
    glint.addColorStop(0.5, 'rgba(255, 244, 220, 0.075)');
    glint.addColorStop(1, 'rgba(255, 244, 220, 0)');
    ctx.fillStyle = glint;
    ctx.fillRect(gx, 0, 220, height);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  if (o.backdrop) {
    ctx.fillStyle = 'rgba(4, 8, 11, 0.06)';
    ctx.fillRect(0, 0, width, height);
  }
}
