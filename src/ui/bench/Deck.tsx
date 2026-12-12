import type { GameController } from '../controller';
import { sfx } from '../sound';

const SPEEDS = [1, 2, 4, 8, 12, 20, 32, 60, 120, 240];

interface Props {
  controller: GameController;
  /** Run and Reset only, while the tutorial is teaching. */
  minimal?: boolean;
  muted: boolean;
  onToggleSound: () => void;
}

const pad2 = (n: number) => n.toString().padStart(2, '0');

/** The control deck at the front of the bench: the pattern, Run, and the smaller keys. */
export function Deck({ controller: c, minimal = false, muted, onToggleSound }: Props) {
  const speedIndex = Math.max(0, SPEEDS.findIndex((s) => s >= c.speed));
  const started = c.running || c.sim.currentTick > 0;
  const active = started && c.pattern.length ? (c.cursor - 1 + c.pattern.length) % c.pattern.length : -1;
  const empty = Array.from({ length: Math.max(0, c.maxPatternLength - c.pattern.length) });
  const runLabel = c.running ? 'Pause' : c.sim.currentTick > 0 && !c.finished ? 'Resume' : 'Run';

  return (
    <div className="deck" role="group" aria-label="Controls">
      <span className="screw tl" aria-hidden="true" />
      <span className="screw tr" aria-hidden="true" />

      <section className="deck-pattern" aria-label="Access pattern">
        <h3 className="engrave">Your pattern</h3>
        <ol className="jacks chips">
          {c.pattern.map((row, i) => (
            <li key={`${i}-${row}`} className={`chip ${i === active ? 'active' : ''}`}>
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
        {c.pattern.length === 0 && <p className="deck-hint">Click an attacker row (marked +) to add it to the loop.</p>}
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
        <button type="button" className="toggle" role="switch" aria-checked={!muted} onClick={onToggleSound}>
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
