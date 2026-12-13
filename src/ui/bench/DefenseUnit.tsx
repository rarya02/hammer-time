import type { DefenseInternals } from '../../sim';
import { DEFENSE_NAMES } from '../format';

const pad2 = (n: number) => n.toString().padStart(2, '0');

/** A count drawn as a row of lamps, with the number beside it. */
function Lamps({ value, max }: { value: number; max: number }) {
  const n = Math.min(12, Math.max(1, max));
  const lit = Math.round((Math.min(value, max) / max) * n);
  return (
    <span className="lamps" title={`${value} of ${max}`}>
      <span className="lamps-row" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <i key={i} className={i < lit ? (i >= n - 2 ? 'on hot' : 'on') : undefined} />
        ))}
      </span>
      <span className="lamps-num">
        {value}
        <span className="visually-hidden"> of {max}</span>
      </span>
    </span>
  );
}

/**
 * What a defense is doing, as a table. The same table is an instrument
 * readout on the bench and an inked table on a result sheet.
 */
export function DefenseTable({ info }: { info: DefenseInternals }) {
  switch (info.id) {
    case 'none':
      return <p className="dnote">Nothing is watching. Only the regular refresh restores charge.</p>;

    case 'refreshRate':
      return (
        <dl className="dfacts">
          <dt>Refreshes per window</dt>
          <dd>{info.multiplier}</dd>
          <dt>Next extra refresh</dt>
          <dd>{info.nextExtraIn === null ? 'none this window' : `in ${info.nextExtraIn} ticks`}</dd>
          <dt>Extra so far</dt>
          <dd>{info.extraRefreshes}</dd>
        </dl>
      );

    case 'para': {
      const recent = [...info.rolls].reverse().slice(0, 6);
      return (
        <>
          <p className="dnote">
            A coin each time a row is opened. Under {info.p} it refreshes both neighbors. Heads so far: <b>{info.hits}</b>.
          </p>
          {recent.length > 0 && (
            <table className="dtable">
              <caption className="visually-hidden">Recent coin flips, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Tick</th>
                  <th scope="col">Row</th>
                  <th scope="col">Coin</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.tick} className={r.refreshed ? 'hit' : undefined}>
                    <td>{r.tick}</td>
                    <td>{pad2(r.row)}</td>
                    <td>{r.roll.toFixed(3)}</td>
                    <td>{r.refreshed ? 'REFRESH' : 'miss'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      );
    }

    case 'trr': {
      const slots = Array.from({ length: info.tableSize }, (_, i) => info.entries[i]);
      const full = info.entries.length >= info.tableSize;
      let next: number | null = null;
      if (full) {
        let best = info.entries[0];
        for (const e of info.entries) if (e.count < best.count || (e.count === best.count && e.insertedAt < best.insertedAt)) best = e;
        next = best.row;
      }
      return (
        <>
          <table className="dtable">
            <caption className="visually-hidden">TRR counter table</caption>
            <thead>
              <tr>
                <th scope="col">Slot</th>
                <th scope="col">Row</th>
                <th scope="col">Count to {info.threshold}</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((e, i) => (
                <tr key={i} className={e && e.row === next ? 'evict' : undefined}>
                  <td>{i}</td>
                  <td>{e ? pad2(e.row) : '--'}</td>
                  <td>{e ? <Lamps value={e.count} max={info.threshold} /> : <span className="dempty">empty</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="dnote">
            {next !== null ? (
              <>
                Table full. A new row pushes out <b>row {pad2(next)}</b>.
              </>
            ) : (
              'Table has free slots.'
            )}{' '}
            {info.lastEvicted !== null && <>Last pushed out: row {pad2(info.lastEvicted)}. </>}
            Refreshes ordered: <b>{info.triggers}</b>.
          </p>
        </>
      );
    }

    case 'graphene': {
      const half = info.entries.length > 4 ? Math.ceil(info.entries.length / 2) : info.entries.length;
      const groups = [info.entries.slice(0, half), info.entries.slice(half)].filter((g) => g.length > 0);
      return (
        <>
          <div className="dpair">
            {groups.map((group, gi) => (
              <table className="dtable" key={gi}>
                <caption className="visually-hidden">Graphene counters, part {gi + 1}</caption>
                <thead>
                  <tr>
                    <th scope="col">Row</th>
                    <th scope="col">Count to {info.threshold}</th>
                  </tr>
                </thead>
                <tbody>
                  {group.map((e, i) => (
                    <tr key={i}>
                      <td>{e.row < 0 ? '--' : pad2(e.row)}</td>
                      <td>{e.row < 0 ? <span className="dempty">empty</span> : <Lamps value={e.count % info.threshold} max={info.threshold} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
          <p className="dnote">
            Spillover <b>{info.spillover}</b> {info.spillover >= info.threshold ? '(reached the threshold: guarantee broken)' : `(stays under ${info.threshold})`}. Reach{' '}
            {info.radius} {info.radius === 1 ? 'row' : 'rows'} each way. Refreshes ordered: <b>{info.triggers}</b>.
          </p>
        </>
      );
    }
  }
}

const LEGENDS: Record<DefenseInternals['id'], string> = {
  none: 'No defense',
  refreshRate: 'Refresh timer',
  para: 'PARA coin',
  trr: 'TRR table',
  graphene: 'Graphene counters',
};

/** The defense as a bench instrument: its counters and tables behind glass, live. */
export function DefenseUnit({ info, on = true }: { info: DefenseInternals; on?: boolean }) {
  return (
    <section className={`unit defense-unit ${on ? 'is-on' : ''}`} aria-label={`Defense internals: ${DEFENSE_NAMES[info.id]}`}>
      <span className="screw tl" aria-hidden="true" />
      <span className="screw tr" aria-hidden="true" />
      <h2 className="legend">{LEGENDS[info.id]}</h2>
      <div className="window dglass">
        <DefenseTable info={info} />
      </div>
    </section>
  );
}
