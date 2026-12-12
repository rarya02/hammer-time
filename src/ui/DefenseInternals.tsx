import type { DefenseInternals as Internals } from '../sim';
import type { GameController } from './controller';
import { DEFENSE_NAMES } from './format';

interface Props {
  controller: GameController;
}

/** Live view into the defense, so players can see why a pattern was caught. */
export function DefenseInternals({ controller: c }: Props) {
  const info = c.sim.defense.inspect();
  return (
    <section className="panel internals" aria-label="Defense internals">
      <h3>
        Defense internals <span className="tag">{DEFENSE_NAMES[info.id]}</span>
      </h3>
      <Body info={info} />
    </section>
  );
}

function Body({ info }: { info: Internals }) {
  switch (info.id) {
    case 'none':
      return <p className="muted">Nothing is watching. Only the regular refresh restores charge.</p>;

    case 'refreshRate':
      return (
        <>
          <p className="muted">
            Full refresh {info.multiplier}x per window. Extra refreshes so far: {info.extraRefreshes}.
          </p>
          <p>
            Next extra refresh:{' '}
            <strong>{info.nextExtraIn === null ? 'none this window' : `in ${info.nextExtraIn} ticks`}</strong>
          </p>
        </>
      );

    case 'para':
      return (
        <>
          <p className="muted">
            Each activation rolls a die. Roll below p = {info.p} refreshes both neighbors. Refreshes so far: {info.hits}.
          </p>
          {info.rolls.length === 0 ? (
            <p className="muted">No rolls yet.</p>
          ) : (
            <table className="mini-table">
              <caption className="visually-hidden">Recent PARA rolls, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Tick</th>
                  <th scope="col">Row</th>
                  <th scope="col">Roll</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {[...info.rolls].reverse().map((r) => (
                  <tr key={r.tick} className={r.refreshed ? 'hit' : undefined}>
                    <td>{r.tick}</td>
                    <td>{r.row}</td>
                    <td>{r.roll.toFixed(3)}</td>
                    <td>{r.refreshed ? `REFRESH ${r.row - 1}, ${r.row + 1}` : 'miss'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      );

    case 'trr': {
      const slots = Array.from({ length: info.tableSize }, (_, i) => info.entries[i]);
      const full = info.entries.length >= info.tableSize;
      let nextVictim: number | null = null;
      if (full) {
        let best = info.entries[0];
        for (const e of info.entries) {
          if (e.count < best.count || (e.count === best.count && e.insertedAt < best.insertedAt)) best = e;
        }
        nextVictim = best.row;
      }
      return (
        <>
          <p className="muted">
            {info.tableSize} counter{info.tableSize === 1 ? '' : 's'}. At {info.threshold} activations, refresh both neighbors and reset. A new row
            evicts the lowest count, oldest first on ties. Triggers: {info.triggers}.
          </p>
          <table className="mini-table">
            <caption className="visually-hidden">TRR counter table</caption>
            <thead>
              <tr>
                <th scope="col">Slot</th>
                <th scope="col">Row</th>
                <th scope="col">Count</th>
                <th scope="col">Since</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((e, i) => (
                <tr key={i} className={e && e.row === nextVictim ? 'evict' : undefined}>
                  <td>{i}</td>
                  <td>{e ? e.row : '-'}</td>
                  <td>
                    {e ? <Bar value={e.count} max={info.threshold} /> : <span className="muted">empty</span>}
                  </td>
                  <td>{e ? `t${e.insertedAt}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small">
            {nextVictim !== null ? (
              <>
                Table full. Next new row evicts <strong>row {nextVictim}</strong>.
              </>
            ) : (
              'Table has free slots.'
            )}
            {info.lastEvicted !== null && <> Last evicted: row {info.lastEvicted}.</>}
          </p>
        </>
      );
    }

    case 'graphene':
      return (
        <>
          <p className="muted">
            Misra-Gries: {info.counters} counter{info.counters === 1 ? '' : 's'} plus a spillover. Every {info.threshold} counts, refresh rows within{' '}
            {info.radius}. Triggers: {info.triggers}.
          </p>
          <table className="mini-table">
            <caption className="visually-hidden">Graphene counter table</caption>
            <thead>
              <tr>
                <th scope="col">Slot</th>
                <th scope="col">Row</th>
                <th scope="col">Count</th>
              </tr>
            </thead>
            <tbody>
              {info.entries.map((e, i) => (
                <tr key={i}>
                  <td>{i}</td>
                  <td>{e.row < 0 ? '-' : e.row}</td>
                  <td>
                    {e.row < 0 ? (
                      <span className="muted">empty</span>
                    ) : (
                      <Bar value={e.count % info.threshold} max={info.threshold} label={String(e.count)} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="spill">
            <span>Spillover</span>
            <Bar value={info.spillover} max={info.threshold} />
            <span className={info.spillover >= info.threshold ? 'hot small' : 'muted small'}>
              {info.spillover >= info.threshold ? 'reached T: guarantee broken' : `stays below ${info.threshold}`}
            </span>
          </div>
        </>
      );
  }
}

function Bar({ value, max, label }: { value: number; max: number; label?: string }) {
  const f = Math.max(0, Math.min(1, value / max));
  return (
    <span className="bar" title={`${value} of ${max}`}>
      <span className="bar-track">
        <span className="bar-fill" style={{ width: `${f * 100}%` }} />
      </span>
      <span className="bar-num">{label ?? value}</span>
    </span>
  );
}
