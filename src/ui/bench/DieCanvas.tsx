import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { GameController } from '../controller';
import { onMotionChange, prefersReducedMotion, shakeAllowed } from '../motion';
import { DieFx, dieGeometry, drawDie, type DieGeometry } from './die';

interface Props {
  controller: GameController;
  /** Rows the player may add. Each gets a key in the gutter. */
  addableRows?: readonly number[];
  /** Rows a scripted attacker strikes. Marked in the gutter, not clickable. */
  scriptedRows?: readonly number[];
  onRowPick?: (row: number) => void;
  /** When given, a click on the die picks a cell instead of a row (the sandbox probe). */
  onCellPick?: (row: number, col: number) => void;
  /** Hide the row gutter: used for the attract mode behind the title. */
  bare?: boolean;
  /** Dim the die a little (title backdrop). */
  backdrop?: boolean;
  /** The element that takes the hit when a strike lands. */
  shakeRef?: RefObject<HTMLElement | null>;
  /** Called with the tick's events, after the die has taken them in. */
  fxRef?: RefObject<DieFx | null>;
}

/**
 * Height of everything on the bench screen that is not die rows: the top
 * strip, the board around the die, the deck, and the gaps between them.
 * Measured, so it stays right when any of them changes.
 */
function benchChrome(wrap: HTMLElement): number {
  const bench = wrap.closest<HTMLElement>('.bench');
  const board = bench?.querySelector<HTMLElement>('.board');
  if (!bench || !board) return 452;
  const h = (sel: string) => bench.querySelector<HTMLElement>(sel)?.offsetHeight ?? 0;
  const style = getComputedStyle(bench);
  const pads = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.rowGap || '0') * 2;
  // Strips of paper across the bench (a callout, the pointer to the tutorial) take room too.
  let notes = 0;
  for (const n of bench.querySelectorAll<HTMLElement>('.note-strip')) notes += n.offsetHeight + parseFloat(style.rowGap || '0');
  return h('.bench-top') + (board.offsetHeight - wrap.offsetHeight) + h('.deck') + pads + notes + 20;
}

const pad2 = (n: number) => n.toString().padStart(2, '0');

function LockGlyph() {
  return (
    <svg className="lock-glyph" viewBox="0 0 9 11" aria-hidden="true">
      <path d="M2.5 5V3.2a2 2 0 0 1 4 0V5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <rect x="1" y="5" width="7" height="5.5" rx="1" fill="currentColor" />
    </svg>
  );
}

/** The bare die on a canvas, with a gutter of row keys beside it. Drives the controller every frame. */
export function DieCanvas({ controller, addableRows = [], scriptedRows = [], onRowPick, onCellPick, bare = false, backdrop = false, shakeRef, fxRef }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoverRef = useRef<number | null>(null);
  const { rows, cols } = controller.sim.config;
  const [geo, setGeo] = useState<DieGeometry | null>(null);
  const geoRef = useRef<DieGeometry | null>(null);
  geoRef.current = geo;
  const addKey = addableRows.join(',');
  const addable = useMemo(() => new Set(addKey ? addKey.split(',').map(Number) : []), [addKey]);
  const clickable = !!onRowPick;
  const fx = useMemo(() => new DieFx(rows, cols), [rows, cols]);

  useEffect(() => {
    if (fxRef) fxRef.current = fx;
    // The setting can change while the chip is on the bench.
    const sync = () => {
      fx.reduced = prefersReducedMotion();
    };
    sync();
    return onMotionChange(sync);
  }, [fx, fxRef]);

  // Visual state follows the sim: events in, and a clean slate on reset.
  useEffect(() => {
    const off = controller.onTickEvents((events, quiet) => {
      if (!quiet) fx.ingest(events, performance.now(), controller.target, geoRef.current);
    });
    return off;
  }, [controller, fx]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const width = Math.floor(el.clientWidth);
      if (width <= 0) return;
      // On a wide screen the bench is one screen tall, so the rows share what height is left.
      // A phone scrolls instead.
      const maxCellH = !bare && window.innerWidth > 980 ? Math.floor((window.innerHeight - benchChrome(el)) / rows) : 30;
      const next = dieGeometry(width, rows, cols, maxCellH);
      setGeo((prev) => (prev && prev.width === next.width && prev.cellH === next.cellH ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [rows, cols, bare]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !geo) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(geo.width * dpr);
    canvas.height = Math.round(geo.height * dpr);
    canvas.style.width = `${geo.width}px`;
    canvas.style.height = `${geo.height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0;
    let last = performance.now();
    let lastTick = controller.sim.currentTick;
    let shaking = false;
    const frame = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      fx.speed = controller.speed;
      controller.frame(dt, now);
      // A reset rebuilds the sim: drop every effect that belonged to the old run.
      if (controller.sim.currentTick < lastTick) fx.clear();
      lastTick = controller.sim.currentTick;
      fx.step(dt);
      drawDie(ctx, controller, fx, geo, { now, dt, hoverRow: hoverRef.current, backdrop });
      const target = shakeRef?.current;
      if (target) {
        if (fx.shake > 0 && shakeAllowed()) {
          const a = fx.shake;
          target.style.transform = `translate3d(${((Math.random() - 0.5) * 2 * a).toFixed(2)}px, ${((Math.random() - 0.5) * 2 * a).toFixed(2)}px, 0)`;
          shaking = true;
        } else if (shaking) {
          target.style.transform = '';
          shaking = false;
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      if (shakeRef?.current) shakeRef.current.style.transform = '';
    };
  }, [controller, fx, geo, backdrop, shakeRef]);

  const rowAt = (clientY: number): number | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !geo) return null;
    const row = Math.floor((clientY - rect.top - geo.pad) / geo.cellH);
    return row >= 0 && row < rows ? row : null;
  };
  const colAt = (clientX: number): number | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !geo) return null;
    const col = Math.floor((clientX - rect.left - geo.pad) / geo.cellW);
    return col >= 0 && col < cols ? col : null;
  };

  const focusSibling = (e: KeyboardEvent<HTMLButtonElement>, dir: 1 | -1) => {
    const keys = Array.from(wrapRef.current?.parentElement?.querySelectorAll<HTMLButtonElement>('button.row-key') ?? []);
    const next = keys[(keys.indexOf(e.currentTarget) + dir + keys.length) % keys.length];
    next?.focus();
    e.preventDefault();
  };

  const target = controller.target;
  const inPattern = new Set(controller.pattern);
  const cellH = geo?.cellH ?? 24;
  const pad = geo?.pad ?? 10;

  return (
    <div className={`die2 ${bare ? 'bare' : ''}`} data-tut="die">
      {!bare && (
        <div className="row-keys" style={{ gridTemplateRows: `repeat(${rows}, ${cellH}px)`, paddingBlock: pad }}>
          {Array.from({ length: rows }, (_, r) => {
            const isTarget = target?.row === r;
            if (addable.has(r) && clickable) {
              return (
                <div key={r} className="row-slot" data-row-label={r}>
                  <button
                    type="button"
                    className={`row-key ${inPattern.has(r) ? 'in-pattern' : ''}`}
                    data-space-shortcut
                    data-row={r}
                    aria-label={`Row ${r}, attacker. Add to pattern.`}
                    onClick={() => onRowPick?.(r)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') focusSibling(e, 1);
                      if (e.key === 'ArrowUp') focusSibling(e, -1);
                    }}
                  >
                    <span aria-hidden="true">+</span>
                    {pad2(r)}
                  </button>
                </div>
              );
            }
            const isScripted = scriptedRows.includes(r);
            const role = isScripted ? 'Attacker, scripted' : isTarget ? 'Lock bit row, off limits' : 'Locked';
            return (
              <div key={r} className={`row-slot ${isTarget ? 'locked' : ''} ${isScripted ? 'scripted' : ''}`} data-row-label={r}>
                <span className="visually-hidden">{`Row ${r}, ${role}.`}</span>
                {isTarget && !isScripted && <LockGlyph />}
                <span aria-hidden="true">
                  {isScripted && 'A'}
                  {pad2(r)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <div className="die2-canvas" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          data-tut="canvas"
          onMouseMove={(e) => {
            if (onCellPick) {
              e.currentTarget.style.cursor = 'crosshair';
              return;
            }
            const r = rowAt(e.clientY);
            hoverRef.current = r !== null && clickable && addable.has(r) ? r : null;
            e.currentTarget.style.cursor = hoverRef.current !== null ? 'pointer' : 'default';
          }}
          onMouseLeave={() => (hoverRef.current = null)}
          onClick={(e) => {
            const r = rowAt(e.clientY);
            if (onCellPick) {
              const col = colAt(e.clientX);
              if (r !== null && col !== null) onCellPick(r, col);
              return;
            }
            if (r !== null && clickable && addable.has(r)) onRowPick?.(r);
          }}
        />
      </div>
    </div>
  );
}
