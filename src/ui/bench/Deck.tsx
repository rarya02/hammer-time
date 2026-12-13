import type { GameController } from '../controller';
import { useGame } from '../game';
import { RUN_SPEEDS } from '../settings';
import { sfx } from '../sound';
import { useBenchNav } from './BenchFrame';

const SPEEDS: readonly number[] = RUN_SPEEDS;

interface Props {
  controller: GameController;
  /** Run and Reset only, while the tutorial is teaching. */
  minimal?: boolean;
}

const pad2 = (n: number) => n.toString().padStart(2, '0');

/** The control deck at the front of the bench: the pattern, Run, and the smaller keys. */
export function Deck({ controller: c, minimal = false }: Props) {
  const game = useGame();
  const nav = useBenchNav();
  const muted = game.settings.muted;
  const locked = c.patternLocked;
  const speedIndex = Math.max(0, SPEEDS.findIndex((s) => s >= c.speed));
  const started = c.running || c.sim.currentTick > 0;
  const active = started && c.pattern.length ? (c.cursor - 1 + c.pattern.length) % c.pattern.length : -1;
  // Short patterns show every free slot. Long ones (the sandbox) show the next one only.
  const free = Math.max(0, c.maxPatternLength - c.pattern.length);
  const empty = Array.from({ length: locked ? 0 : c.maxPatternLength <= 6 ? free : Math.min(1, free) });
  const runLabel = c.running ? 'Pause' : c.sim.currentTick > 0 && !c.finished ? 'Resume' : 'Run';

  return (
    <div className="deck" role="group" aria-label="Controls">
      <span className="screw tl" aria-hidden="true" />
      <span className="screw tr" aria-hidden="true" />

      <section className="deck-pattern" aria-label="Your pattern">
        <h3 className="engrave">{locked ? 'Attacker pattern (scripted)' : 'Your pattern'}</h3>
        <ol className="jacks chips">
          {c.pattern.map((row, i) => (
            <li key={`${i}-${row}`} className={`chip ${i === active ? 'active' : ''}`}>
              {locked ? (
                <span className="jack lit fixed">{pad2(row)}</span>
              ) : (
                <button
                  type="button"
                  className="jack lit"
                  data-space-shortcut
                  onClick={() => {
                    sfx.click();
                    c.removeAt(i);
                  }}
                  aria-label={`Step ${i + 1}: row ${row}. Remove.`}
                  title="Remove"
                >
                  {pad2(row)}
                </button>
              )}
            </li>
          ))}
          {empty.map((_, i) => (
            <li key={`e${i}`} className="jack" aria-hidden="true" />
          ))}
          <li className="loop-mark" aria-label="then repeat">
            <svg viewBox="0 0 56 44" aria-hidden="true">
              <path d="M6 30 h30 a10 10 0 0 0 0 -20 h-22" fill="none" stroke="currentColor" strokeWidth="3" />
              <path d="M22 3 l-9 7 9 7" fill="none" stroke="currentColor" strokeWidth="3" />
            </svg>
            <span className="engrave" aria-hidden="true">
              Loop
            </span>
          </li>
        </ol>
        {c.pattern.length === 0 && !locked && <p className="deck-hint">Click a row marked + to add it to your pattern.</p>}
      </section>

      <div className="deck-keys">
        <button
          type="button"
          className={`runbtn ${c.running ? 'is-running' : ''}`}
          onClick={() => {
            sfx.click();
            c.toggle();
          }}
          disabled={!c.canRun && !c.running}
          aria-keyshortcuts="Space"
          data-tut="run"
        >
          {runLabel}
        </button>
        <button
          type="button"
          className="keybtn"
          onClick={() => {
            sfx.click();
            c.reset();
          }}
          aria-keyshortcuts="R"
        >
          Reset
        </button>
        {!minimal && (
          <button type="button" className="keybtn" onClick={() => c.stepOnce()} disabled={!c.canRun} aria-keyshortcuts="S">
            Step
          </button>
        )}
        {!minimal && (
          <button type="button" className="keybtn" onClick={() => c.skipToEnd()} disabled={!c.canRun} aria-keyshortcuts="F">
            Skip to end
          </button>
        )}
      </div>

      <div className="deck-side">
        {!minimal && (
          <label className="fader speed">
            <span className="engrave">Speed</span>
            <input
              type="range"
              min={0}
              max={SPEEDS.length - 1}
              step={1}
              value={speedIndex}
              onChange={(e) => c.setSpeed(SPEEDS[Number(e.target.value)])}
              aria-valuetext={`${SPEEDS[speedIndex]} ticks per second`}
            />
            <output>{SPEEDS[speedIndex]}/s</output>
          </label>
        )}
        {/* On a phone the deck is under the thumb, so the pause menu has a key here as well as at the top. */}
        {nav && (
          <button type="button" className="keybtn deck-menu" onClick={nav.openMenu} aria-haspopup="dialog">
            Menu
          </button>
        )}
        <button type="button" className="toggle" role="switch" aria-checked={!muted} onClick={game.toggleSound}>
          <span className="engrave">Sound</span>
          <span className="toggle-track" aria-hidden="true">
            <i />
          </span>
          <span className="state">{muted ? 'off' : 'on'}</span>
        </button>
      </div>
    </div>
  );
}
