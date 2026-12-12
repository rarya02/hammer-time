import type { GameController } from '../controller';
import { Scope } from './Scope';
import { SevenSeg } from './SevenSeg';

/** The oscilloscope in its casing. On a phone it rides at the top of the screen for the whole run. */
export function ScopeUnit({ controller: c, on, title = 'Lock bit charge' }: { controller: GameController; on: boolean; title?: string }) {
  const flipped = !!c.target && c.sim.isFlipped(c.target.row, c.target.col);
  const pct = Math.round(c.lockFraction() * 100);
  return (
    <section className={`unit scope ${on ? 'is-on' : ''}`} aria-label="Oscilloscope">
      <span className="screw tl" aria-hidden="true" />
      <span className="screw tr" aria-hidden="true" />
      <div className="scope-head">
        <h2 className="legend">{title}</h2>
        {/* On a phone the big readout scrolls away with the chip, so the scope carries its own. */}
        <span className="window scope-pct" aria-hidden="true">
          <SevenSeg value={flipped ? 'OPEN' : String(pct).padStart(3, ' ')} on={on} />
        </span>
      </div>
      <Scope controller={c} on={on} />
      <div className="scope-foot" aria-hidden="true">
        <i className="knob" />
        <i className="knob k2" />
        <span className="dymo small">Flip at the line</span>
        <span className="lamp-row">
          <i className={`led ${c.running ? 'green' : ''}`} /> Trig
        </span>
      </div>
    </section>
  );
}

export interface CounterCell {
  label: string;
  value: string;
  color?: string;
  /** Flash the display: the last ticks before a refresh. */
  pulse?: boolean;
  /** Plain text beside the digits, such as a unit or a par. */
  note?: string;
}

/** A row of seven segment counters. */
export function CountersUnit({ cells, on }: { cells: CounterCell[]; on: boolean }) {
  return (
    <section className={`unit counters ${on ? 'is-on' : ''}`} aria-label="Counters" style={{ gridTemplateColumns: cells.map((c) => `${Math.max(2, c.value.length)}fr`).join(' ') }}>
      {cells.map((cell) => (
        <div key={cell.label} className={cell.pulse ? 'pulse' : undefined}>
          <h2 className="legend">{cell.label}</h2>
          <span className="window" aria-hidden="true">
            <SevenSeg value={cell.value} color={cell.color} on={on} />
          </span>
          {cell.note && <span className="counter-note">{cell.note}</span>}
        </div>
      ))}
    </section>
  );
}
