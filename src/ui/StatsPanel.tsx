import type { GameController } from './controller';
import { pct } from './format';

interface Props {
  controller: GameController;
  /** Defense refreshes and overhead. Hidden on chips with no defense to count. */
  showDefense?: boolean;
}

export function StatsPanel({ controller: c, showDefense = true }: Props) {
  const s = c.sim.stats;
  const interval = c.sim.config.refreshInterval;
  const until = c.sim.ticksUntilRefresh;
  const target = c.target;
  let targetInfo: { loss: number; threshold: number; flipped: boolean } | null = null;
  if (target) {
    const cell = c.sim.cell(target.row, target.col);
    targetInfo = { loss: 1 - cell.charge, threshold: cell.threshold, flipped: cell.flipped };
  }
  return (
    <section className="panel stats" aria-label="Simulation stats">
      <dl className="stat-grid">
        <div>
          <dt>Tick</dt>
          <dd>
            {s.ticks}
            {c.budget !== null && <span className="muted small">/{c.budget}</span>}
          </dd>
        </div>
        <div>
          <dt>Activations</dt>
          <dd>{s.activations}</dd>
        </div>
        <div>
          <dt>Flips</dt>
          <dd className={s.flips > 0 ? 'hot' : undefined}>{s.flips}</dd>
        </div>
        {showDefense && (
          <div>
            <dt>Def. refreshes</dt>
            <dd>{s.defensiveRefreshes}</dd>
          </div>
        )}
        {showDefense && (
          <div>
            <dt>Overhead</dt>
            <dd>{pct(s.overheadPct)}</dd>
          </div>
        )}
      </dl>

      <Meter
        label="Next regular refresh"
        valueText={`in ${until} tick${until === 1 ? '' : 's'}`}
        fraction={1 - until / interval}
        kind="refresh"
      />
      {targetInfo && (
        <Meter
          label={`Target r${target!.row} c${target!.col}`}
          valueText={
            targetInfo.flipped
              ? 'FLIPPED'
              : `leak ${targetInfo.loss.toFixed(2)} of ${targetInfo.threshold.toFixed(2)}`
          }
          fraction={targetInfo.flipped ? 1 : targetInfo.loss / targetInfo.threshold}
          kind="target"
        />
      )}
    </section>
  );
}

function Meter({
  label,
  valueText,
  fraction,
  kind,
}: {
  label: string;
  valueText: string;
  fraction: number;
  kind: 'refresh' | 'target';
}) {
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <div className={`meter ${kind}`}>
      <div className="meter-head">
        <span>{label}</span>
        <span className="meter-value">{valueText}</span>
      </div>
      <div
        className="meter-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(f * 100)}
        aria-valuetext={valueText}
      >
        <div className="meter-fill" style={{ width: `${f * 100}%` }} />
      </div>
    </div>
  );
}
