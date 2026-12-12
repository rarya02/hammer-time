import { useEffect, useRef } from 'react';
import type { GameController } from '../controller';
import { prefersReducedMotion } from '../motion';

interface Props {
  controller: GameController;
  /** False until the instrument has powered on. */
  on?: boolean;
}

/** Ticks on screen at once when a run has no budget. */
const SCROLL_SPAN = 256;
/** Where the flip line sits on the screen, as a share of its height from the top. */
const FLIP_Y = 0.84;
const FULL_Y = 0.14;

/**
 * The oscilloscope: the lock bit's charge over the whole run, drawn live
 * from the sim, with the flip line it must not reach. Every refresh shows as
 * the trace snapping back to the top, so a failed run reads at a glance.
 */
export function Scope({ controller, on = true }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = prefersReducedMotion();
    let raf = 0;
    let w = 0;
    let h = 0;
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(canvas);

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (w === 0 || h === 0) return;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#04120b';
      ctx.fillRect(0, 0, w, h);
      if (!on) return;

      const interval = controller.sim.config.refreshInterval;
      const trace = controller.trace;
      const frac = trace[trace.length - 1];
      // A level shows its whole budget. With no budget (the sandbox) the screen scrolls,
      // showing the most recent ticks.
      const span = controller.budget ?? SCROLL_SPAN;
      const start = controller.budget === null ? Math.max(0, trace.length - 1 - span) : 0;
      // The absolute tick of trace[0], so refresh marks land where the refreshes were.
      const tick0 = controller.sim.currentTick - (trace.length - 1);
      const X = (i: number) => 6 + ((i - start) / span) * (w - 12);
      const Y = (f: number) => h * (FULL_Y + (1 - f) * (FLIP_Y - FULL_Y));

      // Graticule
      ctx.strokeStyle = 'rgba(70, 150, 105, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 8; i++) {
        ctx.moveTo(Math.round((w * i) / 8) + 0.5, 0);
        ctx.lineTo(Math.round((w * i) / 8) + 0.5, h);
      }
      for (let i = 1; i < 6; i++) {
        ctx.moveTo(0, Math.round((h * i) / 6) + 0.5);
        ctx.lineTo(w, Math.round((h * i) / 6) + 0.5);
      }
      ctx.stroke();

      // Where each regular refresh falls.
      ctx.fillStyle = 'rgba(125, 255, 176, 0.5)';
      ctx.font = `600 ${Math.min(11, Math.max(9, Math.round(h * 0.062)))}px 'IBM Plex Mono', monospace`;
      ctx.textAlign = 'center';
      const firstAbs = tick0 + start;
      for (let t = Math.ceil(Math.max(1, firstAbs) / interval) * interval; t < firstAbs + span; t += interval) {
        const x = X(t - tick0);
        ctx.fillRect(x, h * 0.06, 1, h * 0.86);
        ctx.fillText('R', x, h * 0.055 + 8);
      }

      // The flip line. It flashes as the trace closes in, and says so in words too.
      const near = controller.running && frac < 0.3;
      const flash = near && !reduced ? 0.55 + 0.45 * Math.sin(now * 0.02) : 1;
      ctx.strokeStyle = `rgba(255, 90, 60, ${near ? flash : 0.9})`;
      ctx.lineWidth = near ? 3 : 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(0, Y(0));
      ctx.lineTo(w, Y(0));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(255, 138, 112, ${flash})`;
      ctx.textAlign = 'right';
      ctx.font = `600 ${Math.min(13, Math.max(10, Math.round(h * 0.07)))}px 'IBM Plex Mono', monospace`;
      ctx.fillText(near ? 'FLIP LINE CLOSE' : 'FLIP LINE', w - 8, Y(0) + 15);

      // The trace: one step per tick.
      const wobble = reduced || controller.running || trace.length > 1 ? 0 : Math.sin(now * 0.004) * 0.006;
      ctx.beginPath();
      ctx.moveTo(X(start), Y(trace[start] + wobble));
      for (let t = start + 1; t < trace.length; t++) {
        ctx.lineTo(X(t), Y(trace[t - 1]));
        ctx.lineTo(X(t), Y(trace[t]));
      }
      if (trace.length === 1) {
        // Idle: a live, flat line waiting at full charge.
        for (let x = 0; x <= 1; x += 0.05) ctx.lineTo(X(0) + x * (w - 12), Y(trace[0] + (reduced ? 0 : Math.sin(now * 0.006 + x * 9) * 0.004)));
      }
      const hot = frac < 0.3;
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = hot ? 'rgba(255, 170, 110, 0.5)' : 'rgba(125, 255, 176, 0.45)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = hot ? '#ffe2c8' : '#dcffe9';
      ctx.lineWidth = 2;
      ctx.stroke();

      // The beam
      const bx = trace.length === 1 ? X(0) + (reduced ? 0 : ((now * 0.00025) % 1) * (w - 12)) : X(trace.length - 1);
      const by = Y(frac);
      const halo = ctx.createRadialGradient(bx, by, 0, bx, by, 16);
      halo.addColorStop(0, hot ? 'rgba(255, 200, 160, 0.9)' : 'rgba(190, 255, 215, 0.9)');
      halo.addColorStop(1, 'rgba(125, 255, 176, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(bx - 16, by - 16, 32, 32);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';

      if (!reduced) {
        // A tube is never perfectly steady.
        ctx.fillStyle = `rgba(0, 0, 0, ${0.03 + 0.03 * Math.sin(now * 0.05)})`;
        ctx.fillRect(0, 0, w, h);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [controller, on]);

  const frac = controller.lockFraction();
  const flipped = controller.outcome === 'breached';
  return (
    <div className="tube scope-tube">
      <canvas ref={ref} aria-hidden="true" />
      <span className="visually-hidden">
        Oscilloscope: lock bit charge {flipped ? 'has crossed the flip line' : `${Math.round(frac * 100)} percent above the flip line`}.
      </span>
    </div>
  );
}
