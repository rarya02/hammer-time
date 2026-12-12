import { useCallback, useEffect, useState } from 'react';
import type { DefendLevel } from '../levels';
import { Simulation, type DefenseSpec } from '../sim';
import { Announcer } from './Announcer';
import { Controls } from './Controls';
import { DefenseControls } from './DefenseControls';
import { DefenseInternals } from './DefenseInternals';
import { pct } from './format';
import { MemoryGrid } from './MemoryGrid';
import { PatternBar } from './PatternBar';
import { starsFor, type LevelProgress } from './progress';
import { ShortcutLegend } from './Shortcuts';
import { StatsPanel } from './StatsPanel';
import { useController } from './useController';
import { useShortcuts } from './useShortcuts';

interface Props {
  level: DefendLevel;
  number: number;
  progress: LevelProgress | undefined;
  hasNext: boolean;
  onResult: (update: LevelProgress) => void;
  onNext: () => void;
}

export function DefendScreen({ level, number, progress, hasNext, onResult, onNext }: Props) {
  const [spec, setSpec] = useState<DefenseSpec>(level.startDefense);
  const factory = useCallback(() => new Simulation(level.sim, spec), [level, spec]);
  const c = useController(
    factory,
    { budget: level.tickBudget, target: level.target, lockedPattern: level.attackPattern, stopOnAnyFlip: true },
    level.id,
  );
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    setSpec(level.startDefense);
    setShowHint(false);
  }, [level]);

  // A new defense means a fresh run.
  useEffect(() => {
    c.rebuild(factory);
  }, [c, factory]);

  useEffect(
    () =>
      c.onOutcome((o) => {
        if (o === 'exhausted' && c.sim.stats.flips === 0) {
          const overhead = c.sim.stats.overheadPct;
          onResult({ completed: true, bestOverhead: overhead, stars: starsFor(overhead, level.par) });
        }
      }),
    [c, level.par, onResult],
  );

  useShortcuts({
    ' ': () => c.toggle(),
    s: () => c.stepOnce(),
    r: () => c.reset(),
    f: () => c.skipToEnd(),
    h: () => setShowHint((v) => !v),
  });

  const stats = c.sim.stats;
  const held = c.outcome === 'exhausted' && stats.flips === 0;
  const stars = held ? starsFor(stats.overheadPct, level.par) : 0;

  return (
    <div className="screen play">
      <Announcer controller={c} />
      <header className="level-head">
        <p className="eyebrow">
          Defend {number} <span className="sep">/</span> par {level.par}% overhead
          {progress?.bestOverhead !== undefined && (
            <>
              {' '}
              <span className="sep">/</span> your best {pct(progress.bestOverhead)}
            </>
          )}
        </p>
        <h2>{level.title}</h2>
        <p className="briefing">{level.briefing}</p>
      </header>

      <div className="play-grid">
        <div className="play-main">
          <MemoryGrid controller={c} attackerRows={level.attackPattern} scripted />
          <PatternBar controller={c} />
          <Controls controller={c} />
          {c.outcome === 'breached' && (
            <section className="panel result lose" aria-label="Breach">
              <p className="banner lose">BREACH</p>
              <p>
                A bit flipped on tick {stats.ticks}. Adjust the defense and run again. The score only counts runs with
                zero flips.
              </p>
            </section>
          )}
          {held && (
            <section className="panel result win" aria-label="Defense held">
              <p className="banner">HELD</p>
              <p>
                Zero flips in {stats.ticks} ticks at <strong>{pct(stats.overheadPct)}</strong> overhead.{' '}
                <span className="stars" aria-label={`${stars} of 3 stars`}>
                  {'★'.repeat(stars)}
                  <span className="muted">{'☆'.repeat(3 - stars)}</span>
                </span>
              </p>
              <p className="muted small">
                {stars === 3 ? 'At or under par.' : `Par is ${level.par}%. Can you defend for less?`}
              </p>
              <h3>What just happened</h3>
              <p>{level.debrief}</p>
              {hasNext && (
                <button type="button" className="btn primary" onClick={onNext}>
                  Next level
                </button>
              )}
            </section>
          )}
        </div>

        <aside className="play-side">
          <section className="panel">
            <DefenseControls
              spec={spec}
              allowed={level.allowedDefenses}
              onChange={setSpec}
              idPrefix={level.id}
              disabled={c.running}
            />
          </section>
          <StatsPanel controller={c} />
          <DefenseInternals controller={c} />
          <section className="panel hint">
            <button type="button" className="link-btn" aria-expanded={showHint} onClick={() => setShowHint((v) => !v)}>
              {showHint ? 'Hide hint' : 'Show hint'}
            </button>
            {showHint && <p>{level.hint}</p>}
          </section>
          <ShortcutLegend edit={false} />
        </aside>
      </div>
    </div>
  );
}
