import { useEffect } from 'react';
import { ACHIEVEMENTS } from '../../game/achievements';
import { starTotals, shareText } from '../../game/share';
import { ACT_END, CHIPS, HANDLER, LAB, VENDOR } from '../../game/story';
import { ATTACK_LEVELS, DEFEND_LEVELS, type Level } from '../../levels';
import { pct } from '../format';
import { useGame } from '../game';
import { prefersReducedMotion } from '../motion';
import { sfx, startAmbient, stopAmbient } from '../sound';
import { BenchBackdrop } from './BenchFrame';
import { CommendationBoard } from './Commendations';
import { Face } from './Intercom';
import { ShareButton } from './ShareButton';

const pad2 = (n: number) => String(n).padStart(2, '0');

function Stars({ n }: { n: number }) {
  return (
    <span className="report-stars" aria-label={`${n} of 3 stars`}>
      {'★'.repeat(n)}
      <span className="dim">{'☆'.repeat(3 - n)}</span>
    </span>
  );
}

/** The end of an act: PARITY's closing message, the stars, what opened, and a result to share. */
export function ActEnd({ act }: { act: 1 | 2 }) {
  const { progress, settings } = useGame();
  const levels: Level[] = act === 1 ? ATTACK_LEVELS : DEFEND_LEVELS;
  const done = !!progress[levels[levels.length - 1].id]?.completed;
  const actTotals = starTotals(progress, levels);
  const all = starTotals(progress);
  const left = ACHIEVEMENTS.length - settings.achievements.length;

  useEffect(() => {
    if (!done) return;
    startAmbient();
    const t = window.setTimeout(() => sfx.stamp(), prefersReducedMotion() ? 0 : 520);
    return () => {
      window.clearTimeout(t);
      stopAmbient();
    };
  }, [done]);

  if (!done) {
    return (
      <div className="bench report-page">
        <BenchBackdrop />
        <main id="main" className="page-main" tabIndex={-1}>
          <article className="paper manual">
            <div className="sheet-frame">
              <h1 className="manual-title">Act {act} report</h1>
              <p>This report is not written yet. Close the last contract of Act {act} first.</p>
              <a className="key primary" href="#/bench">
                Campaign map
              </a>
            </div>
          </article>
        </main>
      </div>
    );
  }

  const unlocked =
    act === 1
      ? ['Act 2: Corvane is the customer now. Three contracts to defend its ADAMANT chip.', 'The test socket, with every parameter exposed.']
      : ['Every chip stays on the bench for another go.', left > 0 ? `${left} ${left === 1 ? 'commendation' : 'commendations'} still to earn.` : 'Every commendation is earned.'];

  return (
    <div className="bench report-page">
      <BenchBackdrop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="bench-top">
        <nav className="page-nav" aria-label="Back">
          <a className="dymo back" href="#/bench">
            <span aria-hidden="true">{'◂'}</span> Map
          </a>
        </nav>
        <div className="bench-top-right">
          <a className="plate" href="#/">
            Hammer Time
          </a>
        </div>
      </header>

      <main id="main" className="report-main" tabIndex={-1}>
        <div className="report-parity">
          <span className="unit" aria-hidden="true">
            <Face mood="win" talking={false} on />
          </span>
          <div className="tape" aria-label={`${HANDLER} says`}>
            {ACT_END[act].map((line) => (
              <p key={line}>&gt; {line}</p>
            ))}
          </div>
        </div>

        <article className="paper report">
          <div className="sheet-frame">
            <header className="sheet-head">
              <p className="sheet-vendor">{LAB.full}</p>
              <p className="manual-head">{act === 1 ? `Test report / ${VENDOR.mark} chips CV14 to CV23` : `Defense review / prepared for ${VENDOR.full}`}</p>
            </header>
            <h1 className="manual-title">{act === 1 ? 'Act 1: the tests' : 'Act 2: the defense'}</h1>
            <p className="stamp good report-stamp" aria-hidden="true">
              Act {act} closed
              <small>{act === 1 ? 'Seven chips tested' : 'Three defenses signed off'}</small>
            </p>

            <table className="report-table">
              <caption className="visually-hidden">Results for every contract in Act {act}</caption>
              <thead>
                <tr>
                  <th scope="col">Contract</th>
                  <th scope="col">Chip</th>
                  <th scope="col">Stars</th>
                  <th scope="col">Best</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((l, i) => {
                  const p = progress[l.id];
                  const chip = CHIPS[l.id];
                  const best =
                    l.kind === 'attack'
                      ? p?.conceded
                        ? 'conceded'
                        : p?.bestTicks !== undefined
                          ? `${p.bestTicks} ticks`
                          : ''
                      : p?.bestOverhead !== undefined
                        ? `${pct(p.bestOverhead)} overhead`
                        : '';
                  const winnable = l.kind === 'defend' || !!l.solution;
                  return (
                    <tr key={l.id}>
                      <td>
                        {pad2((act === 1 ? 0 : ATTACK_LEVELS.length) + i + 1)} {l.title}
                      </td>
                      <td>
                        {chip.code} {chip.name}
                      </td>
                      <td>{winnable ? p?.completed ? <Stars n={p.stars ?? 1} /> : 'open' : p?.completed ? 'unbroken' : 'open'}</td>
                      <td>{best}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="report-total">
              <b>
                {actTotals.got} of {actTotals.max}
              </b>{' '}
              stars in Act {act}. {all.got} of {all.max} over both acts.
            </p>

            <h2 className="sheet-h">Unlocked</h2>
            <ul className="report-unlocked">
              {unlocked.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>

            {settings.achievements.length > 0 && (
              <>
                <h2 className="sheet-h">Commendations</h2>
                <CommendationBoard earned={settings.achievements} only="earned" />
              </>
            )}

            <div className="sheet-actions">
              {act === 1 ? (
                <a className="key primary" href={`#/defend/${DEFEND_LEVELS[0].id}`}>
                  Continue to Act 2
                </a>
              ) : (
                <a className="key primary" href="#/sandbox">
                  Open the test socket
                </a>
              )}
              <ShareButton text={shareText(progress, act === 1 ? 'Hammer Time, Act 1 closed' : 'Hammer Time, both acts closed')} />
              <a className="key" href="#/bench">
                Campaign map
              </a>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
