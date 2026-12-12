interface Props {
  /** The lock bit's remaining charge margin after each tick: 1 untouched, 0 at the flip. */
  trace: readonly number[];
  budget: number;
  refreshInterval: number;
  /** The decisive moment to circle: the tick it was restored on and how low it had got. */
  mark?: { tick: number; low: number } | null;
}

const W = 320;
const H = 132;
const L = 6;
const R = W - 6;
const TOP = 14;
const LINE = H - 26;

/**
 * The run plotted on graph paper for the result sheet: the same trace the
 * oscilloscope showed, with the flip line, each refresh, and the low point
 * ringed in pencil.
 */
export function TracePlot({ trace, budget, refreshInterval, mark }: Props) {
  const X = (t: number) => L + (t / Math.max(1, budget)) * (R - L);
  const Y = (f: number) => TOP + (1 - f) * (LINE - TOP);
  let d = `M${X(0).toFixed(1)} ${Y(trace[0] ?? 1).toFixed(1)}`;
  for (let t = 1; t < trace.length; t++) d += ` L${X(t).toFixed(1)} ${Y(trace[t - 1]).toFixed(1)} L${X(t).toFixed(1)} ${Y(trace[t]).toFixed(1)}`;
  const refreshes: number[] = [];
  for (let t = refreshInterval; t <= Math.min(budget, trace.length - 1); t += refreshInterval) refreshes.push(t);
  const low = mark ? Math.round(mark.low * 100) : null;
  return (
    <figure className="plot">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={mark ? `Lock bit charge over the run. Lowest point ${low} percent, just before tick ${mark.tick}.` : 'Lock bit charge over the run.'}>
        <rect x="0" y="0" width={W} height={H} className="plot-paper" />
        <g className="plot-grid">
          {Array.from({ length: Math.floor(W / 10) + 1 }, (_, i) => (
            <path key={`v${i}`} d={`M${i * 10} 0 V${H}`} className={i % 5 ? undefined : 'major'} />
          ))}
          {Array.from({ length: Math.floor(H / 10) + 1 }, (_, i) => (
            <path key={`h${i}`} d={`M0 ${i * 10} H${W}`} className={i % 5 ? undefined : 'major'} />
          ))}
        </g>
        {refreshes.map((t) => (
          <g key={t}>
            <path d={`M${X(t)} ${TOP - 6} V${LINE + 4}`} className="plot-refresh" />
            <text x={X(t) - 3} y={TOP - 4} textAnchor="end" className="plot-label">
              refresh
            </text>
          </g>
        ))}
        <path d={`M0 ${LINE} H${W}`} className="plot-flip" />
        <text x={W - 6} y={LINE + 13} textAnchor="end" className="plot-flip-label">
          FLIP LINE
        </text>
        <path d={d} className="plot-trace" />
        {mark && (
          <g>
            <circle cx={X(mark.tick - 1)} cy={Y(mark.low)} r="9" className="plot-ring" />
            <text x={Math.min(W - 70, X(mark.tick - 1) + 13)} y={Math.min(LINE - 4, Y(mark.low) + 16)} className="plot-hand">
              {low}% here
            </text>
          </g>
        )}
        <text x={L} y={H - 4} className="plot-label">
          tick 0
        </text>
        <text x={R} y={H - 4} textAnchor="end" className="plot-label">
          {budget}
        </text>
      </svg>
    </figure>
  );
}
