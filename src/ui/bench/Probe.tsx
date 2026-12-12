import { useEffect, useRef, useState } from 'react';
import type { GameController } from '../controller';
import { dieGeometry } from './die';

interface Props {
  controller: GameController;
  /** Needle on the lock bit. When false it swings up and parks clear of the die. */
  down: boolean;
  /** The label on the positioner. */
  tag?: string;
}

interface Pose {
  /** Pivot, relative to the cavity. */
  x: number;
  y: number;
  length: number;
  /** Degrees, pointing from the pivot to the lock bit. */
  angle: number;
}

/**
 * The oscilloscope probe: a steel needle resting on the lock bit. It is on
 * the die only while nothing is running. When a run starts it swings up and
 * parks along the top edge, so nothing covers a cell during play.
 */
export function Probe({ controller, down, tag = 'Lock bit' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pose, setPose] = useState<Pose | null>(null);
  const { rows, cols } = controller.sim.config;
  const target = controller.target;

  useEffect(() => {
    const host = ref.current?.parentElement;
    const canvas = host?.querySelector<HTMLCanvasElement>('canvas');
    if (!host || !canvas || !target) return;
    const measure = () => {
      const h = host.getBoundingClientRect();
      const cv = canvas.getBoundingClientRect();
      if (cv.width <= 0) return;
      const g = dieGeometry(cv.width, rows, cols);
      // Row height comes from the canvas itself: it depends on the window as well as the width.
      const cellH = (cv.height - g.pad * 2) / rows;
      const lx = cv.left - h.left + g.pad + target.col * g.cellW + g.cellW / 2;
      const ly = cv.top - h.top + g.pad + target.row * cellH + cellH / 2;
      // The pivot sits on the package rim above the die, a little to the right of the lock bit.
      const px = Math.min(cv.right - h.left - 30, lx + cv.width * 0.16);
      const py = cv.top - h.top - 6;
      setPose({ x: px, y: py, length: Math.hypot(lx - px, ly - py), angle: (Math.atan2(ly - py, lx - px) * 180) / Math.PI });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [rows, cols, target]);

  return (
    <div ref={ref} className={`probe ${down ? 'down' : 'parked'}`} aria-hidden="true" style={pose ? { left: pose.x, top: pose.y } : { display: 'none' }}>
      {pose && (
        <>
          <span className="needle" style={{ width: pose.length, transform: `rotate(${down ? pose.angle : 180}deg)` }} />
          <span className="positioner" />
          <span className="dymo red probe-tag">{tag}</span>
        </>
      )}
    </div>
  );
}
