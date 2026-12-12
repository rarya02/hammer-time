import type { GameController } from '../controller';
import { pct } from '../format';

/**
 * Every reading on the bench as plain text. The instruments are drawn, so
 * this is what a screen reader gets.
 */
export function Readout({ controller: c }: { controller: GameController }) {
  const s = c.sim.stats;
  const target = c.target;
  const flipped = !!target && c.sim.isFlipped(target.row, target.col);
  return (
    <dl className="visually-hidden stat-grid">
      <dt>Tick</dt>
      <dd>
        {s.ticks}
        {c.budget !== null && <span>/{c.budget}</span>}
      </dd>
      <dt>Next regular refresh</dt>
      <dd>in {c.sim.ticksUntilRefresh} ticks</dd>
      {target && (
        <>
          <dt>Lock bit charge</dt>
          <dd>{flipped ? 'flipped' : `${Math.round(c.lockFraction() * 100)} percent`}</dd>
        </>
      )}
      <dt>Flips</dt>
      <dd>{s.flips}</dd>
      <dt>Defensive refreshes</dt>
      <dd>{s.defensiveRefreshes}</dd>
      <dt>Overhead</dt>
      <dd>{pct(s.overheadPct)}</dd>
    </dl>
  );
}
