import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { GameController } from './controller';
import { FLASH_MS, SWEEP_MS } from './effects';
import { PALETTE, chargeRamp } from './palette';

interface Props {
  controller: GameController;
  attackerRows: readonly number[];
  /** Attacker rows are scripted (defender mode) and not clickable. */
  scripted?: boolean;
  onRowPick?: (row: number) => void;
}

const ATTACKER_RAMP = chargeRamp(PALETTE.attackerHue, 95, 8, 50);
const VICTIM_RAMP = chargeRamp(PALETTE.victimHue, 62, 5, 40);

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Map charge to a ramp step. Cells rarely drain below about 0.4 before they
 * flip or get refreshed, so the visible range is stretched over 0.35..1.
 */
function rampIndex(charge: number): number {
  const t = (charge - 0.35) / 0.65;
  return Math.max(0, Math.min(32, Math.round(t * 32)));
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

export function MemoryGrid({ controller, attackerRows, scripted = false, onRowPick }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoverRef = useRef<number | null>(null);
  const [size, setSize] = useState({ width: 0, cellH: 20 });
  const rows = controller.sim.config.rows;
  const cols = controller.sim.config.cols;
  const attackerKey = attackerRows.join(',');
  // Keyed on the row list so the set, and the draw loop, stay stable across renders.
  const attackerSet = useMemo(() => new Set(attackerKey ? attackerKey.split(',').map(Number) : []), [attackerKey]);
  const clickable = !scripted && !!onRowPick;

  // Track container width.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const width = Math.floor(el.clientWidth);
      const cellW = width / cols;
      const cellH = Math.max(20, Math.min(28, Math.round(cellW * 0.9)));
      setSize((s) => (s.width === width && s.cellH === cellH ? s : { width, cellH }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cols]);

  // Animation loop: draws every frame and advances the controller.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = size.width;
    const height = size.cellH * rows;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const reduced = prefersReducedMotion();
    let raf = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      controller.frame(dt, now);
      render(ctx, controller, width, size.cellH, attackerSet, hoverRef.current, now, reduced);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [controller, size, rows, attackerSet]);

  const rowFromEvent = useCallback(
    (clientY: number): number | null => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const row = Math.floor((clientY - rect.top) / size.cellH);
      return row >= 0 && row < rows ? row : null;
    },
    [rows, size.cellH],
  );

  const focusSibling = (e: KeyboardEvent<HTMLButtonElement>, dir: 1 | -1) => {
    const buttons = Array.from(
      e.currentTarget.parentElement?.parentElement?.querySelectorAll<HTMLButtonElement>('button.row-btn') ?? [],
    );
    const i = buttons.indexOf(e.currentTarget);
    const next = buttons[(i + dir + buttons.length) % buttons.length];
    next?.focus();
    e.preventDefault();
  };

  const target = controller.target;

  return (
    <div className="grid-shell">
      <div className="row-gutter" style={{ gridTemplateRows: `repeat(${rows}, ${size.cellH}px)` }}>
        {Array.from({ length: rows }, (_, r) => {
          const isAttacker = attackerSet.has(r);
          const isTarget = target?.row === r;
          const role = isAttacker ? (scripted ? 'Attacker, scripted' : 'Attacker') : isTarget ? 'Target' : 'Victim, locked';
          if (isAttacker && clickable) {
            return (
              <div key={r} className="row-label">
                <button
                  type="button"
                  className="row-btn attacker"
                  data-space-shortcut
                  aria-label={`Row ${r}, attacker. Add to pattern.`}
                  onClick={() => onRowPick?.(r)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') focusSibling(e, 1);
                    if (e.key === 'ArrowUp') focusSibling(e, -1);
                  }}
                >
                  <span className="role-glyph" aria-hidden="true">A</span>
                  {pad(r)}
                </button>
              </div>
            );
          }
          return (
            <div key={r} className={`row-label ${isAttacker ? 'attacker' : isTarget ? 'target' : 'victim'}`}>
              <span className="visually-hidden">{`Row ${r}, ${role}.`}</span>
              <span aria-hidden="true">
                <span className="role-glyph">{isAttacker ? 'A' : isTarget ? 'T' : 'V'}</span>
                {pad(r)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={clickable ? 'clickable' : undefined}
          onMouseMove={(e) => {
            const r = rowFromEvent(e.clientY);
            hoverRef.current = r !== null && clickable && attackerSet.has(r) ? r : null;
            e.currentTarget.style.cursor = hoverRef.current !== null ? 'pointer' : 'default';
          }}
          onMouseLeave={() => (hoverRef.current = null)}
          onClick={(e) => {
            const r = rowFromEvent(e.clientY);
            if (r !== null && clickable && attackerSet.has(r)) onRowPick?.(r);
          }}
        />
      </div>
    </div>
  );
}

function render(
  ctx: CanvasRenderingContext2D,
  c: GameController,
  width: number,
  cellH: number,
  attackers: Set<number>,
  hover: number | null,
  now: number,
  reduced: boolean,
): void {
  const { rows, cols } = c.sim.config;
  const mem = c.sim.memory;
  const fx = c.effects;
  const cellW = width / cols;
  const height = rows * cellH;
  const gap = cellW >= 12 ? 2 : 1;
  // When nearly every row is an attacker row (sandbox, The Wall), amber
  // everywhere hides the victims. Color only the rows in the pattern instead.
  const amber = attackers.size > rows / 2 ? new Set(c.pattern) : attackers;
  const showBits = cellW >= 15 && cellH >= 16;
  const target = c.target;

  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, width, height);

  if (showBits) {
    ctx.font = `600 ${Math.min(12, Math.floor(cellH * 0.5))}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    const ramp = amber.has(r) ? ATTACKER_RAMP : VICTIM_RAMP;

    // Row tint and hammer pulse.
    const pulse = reduced ? Math.min(fx.pulse[r], 0.5) : fx.pulse[r];
    if (pulse > 0.02) {
      ctx.fillStyle = `rgba(255, 181, 71, ${0.28 * pulse})`;
      ctx.fillRect(0, y, width, cellH);
    }

    for (let col = 0; col < cols; col++) {
      const i = r * cols + col;
      const x = col * cellW;
      const w = cellW - gap;
      const h = cellH - gap;
      if (mem.flipped[i] === 1) {
        ctx.fillStyle = PALETTE.flip;
        ctx.fillRect(x, y, w, h);
        // X mark so a flip never depends on color alone.
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = Math.max(1.25, Math.min(2, cellW / 10));
        const m = Math.max(2, Math.min(w, h) * 0.22);
        ctx.beginPath();
        ctx.moveTo(x + m, y + m);
        ctx.lineTo(x + w - m, y + h - m);
        ctx.moveTo(x + w - m, y + m);
        ctx.lineTo(x + m, y + h - m);
        ctx.stroke();
        continue;
      }
      const charge = mem.charge[i];
      ctx.fillStyle = ramp[rampIndex(charge)];
      ctx.fillRect(x, y, w, h);
      if (showBits) {
        ctx.fillStyle = charge > 0.55 ? 'rgba(4, 8, 12, 0.62)' : 'rgba(201, 212, 224, 0.5)';
        ctx.fillText(mem.bits[i] ? '1' : '0', x + w / 2, y + h / 2 + 0.5);
      }
    }

    if (hover === r) {
      ctx.strokeStyle = PALETTE.hover;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(0.75, y + 0.75, width - 1.5, cellH - 1.5);
    }
  }

  // Refresh sweeps: a bright band crossing the row left to right.
  for (const s of fx.sweeps) {
    const t = (now - s.t0) / SWEEP_MS;
    if (t < 0 || t > 1) continue;
    const color = s.kind === 'defense' ? PALETTE.refresh : PALETTE.window;
    const y = s.row * cellH;
    const alpha = s.kind === 'defense' ? 0.75 : 0.32;
    if (reduced) {
      ctx.fillStyle = `rgba(${color}, ${alpha * 0.4 * (1 - t)})`;
      ctx.fillRect(0, y, width, cellH - gap);
      continue;
    }
    const head = t * (width + 80) - 40;
    const grad = ctx.createLinearGradient(head - 90, 0, head + 6, 0);
    grad.addColorStop(0, `rgba(${color}, 0)`);
    grad.addColorStop(0.85, `rgba(${color}, ${alpha * 0.55})`);
    grad.addColorStop(1, `rgba(${color}, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(Math.max(0, head - 90), y, Math.min(96, head + 6), cellH - gap);
  }

  // Target brackets.
  if (target && target.row < rows && target.col < cols) {
    const x = target.col * cellW;
    const y = target.row * cellH;
    const w = cellW - gap;
    const h = cellH - gap;
    const wobble = reduced ? 0 : Math.sin(now / 220) * 1.2;
    const o = 3 + wobble;
    const l = Math.max(4, Math.min(w, h) * 0.45);
    ctx.strokeStyle = PALETTE.target;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of [
      [x - o, y - o, 1, 1],
      [x + w + o, y - o, -1, 1],
      [x - o, y + h + o, 1, -1],
      [x + w + o, y + h + o, -1, -1],
    ]) {
      ctx.moveTo(cx + dx * l, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * l);
    }
    ctx.stroke();
  }

  // Flip flashes: expanding ring.
  for (const f of fx.flashes) {
    const t = (now - f.t0) / FLASH_MS;
    if (t < 0 || t > 1) continue;
    const cx = f.col * cellW + cellW / 2;
    const cy = f.row * cellH + cellH / 2;
    const radius = (reduced ? 0.6 : 0.6 + t * 2.4) * Math.max(cellW, cellH);
    ctx.strokeStyle = `rgba(255, 255, 255, ${1 - t})`;
    ctx.lineWidth = 2.5 * (1 - t) + 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 77, 141, ${0.35 * (1 - t)})`;
    ctx.fillRect(0, f.row * cellH, width, cellH - gap);
  }
}
