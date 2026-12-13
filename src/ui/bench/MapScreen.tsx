import { useState } from 'react';
import { ACHIEVEMENTS } from '../../game/achievements';
import { shareText, starTotals } from '../../game/share';
import { CHIPS, HANDLER, LAB, VENDOR, mapLine } from '../../game/story';
import { ATTACK_LEVELS, DEFEND_LEVELS, type Level } from '../../levels';
import { pct } from '../format';
import { useGame } from '../game';
import { GameMenu } from '../GameMenu';
import { MenuButton } from '../MenuButton';
import { CONTRACTS, SANDBOX_AFTER, isUnlocked, sandboxUnlocked } from '../unlock';
import { BenchBackdrop } from './BenchFrame';
import { CommendationBoard } from './Commendations';
import { ShareButton } from './ShareButton';
import { Face } from './Intercom';

export { SANDBOX_AFTER, isUnlocked, sandboxUnlocked };

const pad2 = (n: number) => String(n).padStart(2, '0');
const ALL = CONTRACTS;

function Stars({ n }: { n: number }) {
  return (
    <span className="map-stars" aria-label={`${n} of 3 stars`}>
      {'★'.repeat(n)}
      <span className="dim">{'☆'.repeat(3 - n)}</span>
    </span>
  );
}

function MapChip({ level, index }: { level: Level; index: number }) {
  const { progress, settings } = useGame();
  const p = progress[level.id];
  const chip = CHIPS[level.id];
  const attack = level.kind === 'attack';
  const open = isUnlocked(level.id, progress, settings.unlockAll);
  const done = !!p?.completed;
  // Contracts are numbered straight through both acts.
  const title = `Contract ${pad2((attack ? 0 : ATTACK_LEVELS.length) + index + 1)}`;
  const prev = ALL[ALL.findIndex((l) => l.id === level.id) - 1];

  let status;
  if (!open) status = <span className="map-status locked">Sealed. Close {prev?.title} first.</span>;
  else if (!done) status = <span className="map-status open">On the bench</span>;
  else if (p?.conceded) status = <span className="map-status">Unbroken. Conceded.</span>;
  else {
    status = (
      <span className="map-status done">
        <Stars n={p?.stars ?? 1} />
        {attack && p?.bestTicks !== undefined && <span className="map-best">best {p.bestTicks} ticks</span>}
        {!attack && p?.bestOverhead !== undefined && <span className="map-best">best {pct(p.bestOverhead)} overhead</span>}
      </span>
    );
  }

  const body = (
    <>
      <span className="map-socket" aria-hidden="true">
        <span className="map-pkg">
          <b>{chip.name}</b>
          <i>
            {chip.code} / {chip.year}
          </i>
        </span>
        {!open && <span className="map-bag" />}
        {done && !p?.conceded && <span className="map-stamp">{attack ? 'Breached' : 'Held'}</span>}
        {p?.conceded && <span className="map-stamp ink">Unbroken</span>}
      </span>
      <span className="dymo small">{title}</span>
      <span className="map-title">{open ? level.title : chip.name}</span>
      {status}
    </>
  );

  return (
    <li className={`map-chip ${open ? (done ? 'done' : 'open') : 'locked'}`}>
      {open ? (
        <a href={`#/${level.kind}/${level.id}`} aria-label={`${title}: ${level.title}. ${done ? 'Closed.' : 'Open.'}`}>
          {body}
        </a>
      ) : (
        <span className="map-locked" aria-disabled="true">
          {body}
        </span>
      )}
    </li>
  );
}

/** The campaign map: the chips laid out along the bench, each one sealed until the one before it is closed. */
export function MapScreen() {
  const [menu, setMenu] = useState(false);
  const game = useGame();
  const { progress, settings } = game;
  const { got: total, max } = starTotals(progress);
  const act1Done = !!progress[ATTACK_LEVELS[ATTACK_LEVELS.length - 1].id]?.completed;
  const act2Done = !!progress[DEFEND_LEVELS[DEFEND_LEVELS.length - 1].id]?.completed;
  const next = ALL.find((l) => !progress[l.id]?.completed);
  const sandbox = sandboxUnlocked(progress, settings.unlockAll);
  const act2 = isUnlocked(DEFEND_LEVELS[0].id, progress, settings.unlockAll);
  const line = mapLine(next ? { kind: next.kind, name: CHIPS[next.id].name } : null);

  return (
    <div className="bench map">
      <BenchBackdrop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="bench-top">
        <nav className="page-nav" aria-label="Navigation">
          <a className="dymo back" href="#/">
            <span aria-hidden="true">{'◂'}</span> Title
          </a>
          <button type="button" className="dymo" onClick={game.openSettings} aria-haspopup="dialog">
            Settings
          </button>
          <a className="dymo" href="#/manual">
            Manual
          </a>
        </nav>
        <div className="paper slip">
          <p className="slip-title">
            <b>The bench</b> {LAB.full} / contracts
          </p>
          <p className="slip-goal">
            {total} of {max} stars. Chips are sealed until the one before is closed.
          </p>
        </div>
        <div className="bench-top-right">
          <a className="plate" href="#/">
            Hammer Time
          </a>
          <MenuButton onClick={() => setMenu(true)} />
        </div>
      </header>

      <main id="main" className="map-main" tabIndex={-1}>
        <h1 className="visually-hidden">The bench</h1>
        <div className="map-parity">
          <span className="unit" aria-hidden="true">
            <Face mood="idle" talking={false} on />
          </span>
          <p className="tape">
            &gt; {HANDLER}: {line}
          </p>
        </div>

        <section className="map-act" aria-labelledby="act1">
          <h2 id="act1" className="map-act-title">
            <span className="dymo red">Act 1</span> {VENDOR.mark} says its chips cannot be hammered. Find out.
            {act1Done && (
              <a className="map-report" href="#/act/1">
                Read the report
              </a>
            )}
          </h2>
          <ol className="map-path">
            {ATTACK_LEVELS.map((l, i) => (
              <MapChip key={l.id} level={l} index={i} />
            ))}
          </ol>
        </section>

        <section className={`map-act ${act2 ? '' : 'sealed'}`} aria-labelledby="act2">
          <h2 id="act2" className="map-act-title">
            <span className="dymo red">Act 2</span> {act2 ? `${VENDOR.mark} is the customer now. Defend its next chip.` : 'Sealed until The Wall is settled.'}
            {act2Done && (
              <a className="map-report" href="#/act/2">
                Read the report
              </a>
            )}
          </h2>
          <ol className="map-path">
            {DEFEND_LEVELS.map((l, i) => (
              <MapChip key={l.id} level={l} index={i} />
            ))}
          </ol>
        </section>

        <section className="map-medals" aria-labelledby="medals">
          <h2 id="medals" className="map-act-title">
            <span className="dymo">Commendations</span> {settings.achievements.length} of {ACHIEVEMENTS.length} earned.
          </h2>
          <CommendationBoard earned={settings.achievements} />
        </section>

        <section className="map-side" aria-label="Sandbox and sharing">
          <div className={`map-chip sandbox ${sandbox ? 'open' : 'locked'}`}>
            {sandbox ? (
              <a href="#/sandbox">
                <span className="map-socket" aria-hidden="true">
                  <span className="map-pkg">
                    <b>TEST SOCKET</b>
                    <i>every parameter exposed</i>
                  </span>
                </span>
                <span className="dymo small">Sandbox</span>
                <span className="map-title">Free play</span>
                <span className="map-status open">Nothing here counts</span>
              </a>
            ) : (
              <span className="map-locked" aria-disabled="true">
                <span className="map-socket" aria-hidden="true">
                  <span className="map-pkg">
                    <b>TEST SOCKET</b>
                    <i>empty</i>
                  </span>
                  <span className="map-bag" />
                </span>
                <span className="dymo small">Sandbox</span>
                <span className="map-title">Free play</span>
                <span className="map-status locked">Opens after contract {pad2(SANDBOX_AFTER)}.</span>
              </span>
            )}
          </div>
          <div className="map-settings">
            <ShareButton text={shareText(progress, 'Hammer Time, in progress')} className="key small" />
          </div>
          <div className="map-settings">
            <p className="map-settings-note">Sound, display and game options are all in one place.</p>
            <button type="button" className="keybtn" onClick={game.openSettings} aria-haspopup="dialog">
              Settings
            </button>
          </div>
        </section>
      </main>
      {menu && <GameMenu where="map" onClose={() => setMenu(false)} />}
    </div>
  );
}
