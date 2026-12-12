import type { GameController } from './controller';

interface Props {
  controller: GameController;
}

export function PatternBar({ controller: c }: Props) {
  const running = c.running || c.sim.currentTick > 0;
  const active = running && c.pattern.length ? (c.cursor - 1 + c.pattern.length) % c.pattern.length : -1;
  return (
    <section className="pattern" aria-label="Access pattern">
      <div className="pattern-head">
        <h3>{c.patternLocked ? 'Attacker pattern (scripted)' : 'Your pattern'}</h3>
        {!c.patternLocked && (
          <span className="muted small">
            {c.pattern.length}/{c.maxPatternLength}
          </span>
        )}
      </div>
      <ol className="chips">
        {c.pattern.length === 0 && (
          <li className="chip-empty">Click an attacker row (marked +) to add it to the loop.</li>
        )}
        {c.pattern.map((row, i) => (
          <li key={`${i}-${row}`} className={`chip ${i === active ? 'active' : ''}`}>
            {c.patternLocked ? (
              <span className="chip-body">{row.toString().padStart(2, '0')}</span>
            ) : (
              <button
                type="button"
                className="chip-body"
                data-space-shortcut
                onClick={() => c.removeAt(i)}
                aria-label={`Step ${i + 1}: row ${row}. Remove.`}
                title="Remove"
              >
                {row.toString().padStart(2, '0')}
                <span aria-hidden="true" className="chip-x">
                  x
                </span>
              </button>
            )}
          </li>
        ))}
        {c.pattern.length > 0 && (
          <li className="chip-loop" aria-label="then repeat">
            <span aria-hidden="true">loop</span>
          </li>
        )}
      </ol>
      {!c.patternLocked && c.pattern.length > 0 && (
        <button type="button" className="link-btn" onClick={() => c.clearPattern()}>
          Clear pattern
        </button>
      )}
    </section>
  );
}
