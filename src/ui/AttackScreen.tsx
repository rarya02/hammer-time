import { useCallback, useEffect, useState } from 'react';
import type { AttackLevel } from '../levels';
import { Simulation } from '../sim';
import { Announcer } from './Announcer';
import { Controls } from './Controls';
import { DefenseInternals } from './DefenseInternals';
import { describeDefense } from './format';
import { MemoryGrid } from './MemoryGrid';
import { PatternBar } from './PatternBar';
import type { LevelProgress } from './progress';
import { ShortcutLegend } from './Shortcuts';
import { StatsPanel } from './StatsPanel';
import { useController } from './useController';
import { useShortcuts } from './useShortcuts';

interface Props {
  level: AttackLevel;
  number: number;
  progress: LevelProgress | undefined;
  hasNext: boolean;
  onComplete: (update: LevelProgress) => void;
  onFailedRun: () => void;
  onNext: () => void;
}

export function AttackScreen({ level, number, progress, hasNext, onComplete, onFailedRun, onNext }: Props) {
  const factory = useCallback(() => new Simulation(level.sim, level.defense), [level]);
  const c = useController(
    factory,
    { budget: level.tickBudget, target: level.target, maxPatternLength: level.maxPatternLength },
    level.id,
  );
  const [showHint, setShowHint] = useState(false);
  const [conceded, setConceded] = useState(false);

  useEffect(() => {
    setShowHint(false);
    setConceded(false);
  }, [level.id]);

  useEffect(
    () =>
      c.onOutcome((o) => {
        if (o === 'breached') onComplete({ completed: true });
        if (o === 'exhausted') onFailedRun();
      }),
    [c, onComplete, onFailedRun],
  );

  useShortcuts({
    ' ': () => c.toggle(),
    s: () => c.stepOnce(),
    r: () => c.reset(),
    f: () => c.skipToEnd(),
    h: () => setShowHint((v) => !v),
    Backspace: () => c.removeLast(),
  });

  const failedRuns = progress?.failedRuns ?? 0;
  const canConcede = level.concede !== undefined && failedRuns >= level.concede.afterFailedRuns;

  return (
    <div className="screen play">
      <Announcer controller={c} />
      <header className="level-head">
        <p className="eyebrow">
          Attack {number} <span className="sep">/</span> {describeDefense(level.defense)}
        </p>
        <h2>{level.title}</h2>
        <p className="briefing">{level.briefing}</p>
      </header>

      <div className="play-grid">
        <div className="play-main">
          <MemoryGrid controller={c} attackerRows={level.attackerRows} onRowPick={(r) => c.addRow(r)} />
          <PatternBar controller={c} />
          <Controls controller={c} />
          {!conceded && (
            <Result
            level={level}
            outcome={c.outcome}
            tick={c.sim.currentTick}
            hasNext={hasNext}
            canConcede={canConcede && !conceded}
            onNext={onNext}
            onRetry={() => c.reset()}
            onConcede={() => {
              setConceded(true);
              onComplete({ completed: true, conceded: true });
            }}
          />
          )}
          {conceded && level.concede && (
            <section className="panel debrief" aria-label="Why it holds">
              <h3>Why The Wall holds</h3>
              <p>{level.concede.explanation}</p>
              <p>{level.debrief}</p>
              {hasNext && (
                <button type="button" className="btn primary" onClick={onNext}>
                  Next
                </button>
              )}
            </section>
          )}
        </div>

        <aside className="play-side">
          <StatsPanel controller={c} />
          <DefenseInternals controller={c} />
          <section className="panel hint">
            <button type="button" className="link-btn" aria-expanded={showHint} onClick={() => setShowHint((v) => !v)}>
              {showHint ? 'Hide hint' : 'Show hint'}
            </button>
            {showHint && <p>{level.hint}</p>}
          </section>
          <ShortcutLegend />
        </aside>
      </div>
    </div>
  );
}

function Result({
  level,
  outcome,
  tick,
  hasNext,
  canConcede,
  onNext,
  onRetry,
  onConcede,
}: {
  level: AttackLevel;
  outcome: string;
  tick: number;
  hasNext: boolean;
  canConcede: boolean;
  onNext: () => void;
  onRetry: () => void;
  onConcede: () => void;
}) {
  if (outcome === 'breached') {
    return (
      <section className="panel result win" aria-label="Level complete">
        <p className="banner">BIT FLIPPED</p>
        <p className="muted small">Target flipped on tick {tick}.</p>
        <h3>What just happened</h3>
        <p>{level.debrief}</p>
        <div className="row-actions">
          {hasNext && (
            <button type="button" className="btn primary" onClick={onNext}>
              Next level
            </button>
          )}
          <button type="button" className="btn" onClick={onRetry}>
            Replay
          </button>
        </div>
      </section>
    );
  }
  if (outcome === 'exhausted') {
    return (
      <section className="panel result lose" aria-label="Out of budget">
        <p className="banner lose">TARGET HELD</p>
        <p>Out of budget. Change the pattern and try again.</p>
        <div className="row-actions">
          <button type="button" className="btn primary" onClick={onRetry}>
            Try again
          </button>
          {canConcede && (
            <button type="button" className="btn danger" onClick={onConcede}>
              Concede
            </button>
          )}
        </div>
      </section>
    );
  }
  return null;
}
