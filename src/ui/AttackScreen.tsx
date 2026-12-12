import { useCallback, useEffect, useMemo, useState } from 'react';
import { TUTORIAL_ROW, briefFor, chipFor } from '../game/story';
import type { AttackLevel } from '../levels';
import { Simulation } from '../sim';
import { Announcer } from './Announcer';
import { Controls } from './Controls';
import { DefenseInternals } from './DefenseInternals';
import { describeDefense } from './format';
import { Handler } from './Handler';
import { MemoryGrid } from './MemoryGrid';
import { prefersReducedMotion } from './motion';
import { PatternBar } from './PatternBar';
import type { LevelProgress } from './progress';
import { ShortcutLegend } from './Shortcuts';
import { StatsPanel } from './StatsPanel';
import { Coach, Spotlight, useTutorial } from './Tutorial';
import { useController } from './useController';
import { useShortcuts } from './useShortcuts';

interface Props {
  level: AttackLevel;
  number: number;
  total: number;
  progress: LevelProgress | undefined;
  hasNext: boolean;
  /** Run this contract as the guided tutorial. Read once, when the screen opens. */
  tutorial?: boolean;
  onTutorialDone?: () => void;
  onComplete: (update: LevelProgress) => void;
  onFailedRun: () => void;
  onNext: () => void;
}

const TUTORIAL_ROWS = [TUTORIAL_ROW];

export function AttackScreen({
  level,
  number,
  total,
  progress,
  hasNext,
  tutorial = false,
  onTutorialDone,
  onComplete,
  onFailedRun,
  onNext,
}: Props) {
  const factory = useCallback(() => new Simulation(level.sim, level.defense), [level]);
  const c = useController(
    factory,
    { budget: level.tickBudget, target: level.target, maxPatternLength: level.maxPatternLength },
    level.id,
  );
  const [showHint, setShowHint] = useState(false);
  const [conceded, setConceded] = useState(false);
  // Clearing the contract mid tutorial must not end the tutorial, so the flag is held here.
  const [guided, setGuided] = useState(tutorial);
  const tut = useTutorial(c, guided);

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

  const endTutorial = (focus: string) => {
    setGuided(false);
    onTutorialDone?.();
    // Hand focus to the next sensible control without yanking the page to it.
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(focus);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView?.({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }, 0);
  };

  useShortcuts({
    ' ': () => c.toggle(),
    s: () => !guided && c.stepOnce(),
    r: () => c.reset(),
    f: () => !guided && c.skipToEnd(),
    h: () => !guided && setShowHint((v) => !v),
    Backspace: () => c.removeLast(),
    Escape: () => guided && endTutorial('button.row-btn'),
  });

  const failedRuns = progress?.failedRuns ?? 0;
  const canConcede = level.concede !== undefined && failedRuns >= level.concede.afterFailedRuns;
  const chip = chipFor(level.id);
  const brief = briefFor(level.id);
  const defended = level.defense.id !== 'none';
  const reaction = useMemo(
    () =>
      // The handler waits for the tutorial to finish before reacting, so the coach mark does not jump.
      guided ? [] : conceded || c.outcome === 'breached' ? brief.win : c.outcome === 'exhausted' ? brief.fail : [],
    [brief, c.outcome, conceded, guided],
  );

  return (
    <div className={`screen play ${guided ? 'tutorial-on' : ''}`}>
      <Announcer controller={c} />
      <header className="level-head">
        <p className="eyebrow">
          Contract <b>{String(number).padStart(2, '0')}</b> / {String(total).padStart(2, '0')} <span className="sep">/</span>{' '}
          <b>
            {chip.code} {chip.name}
          </b>{' '}
          <span className="sep">/</span> {chip.year}
          {defended && (
            <>
              {' '}
              <span className="sep">/</span> {describeDefense(level.defense)}
            </>
          )}
        </p>
        <h2>{level.title}</h2>
      </header>

      <div className="play-grid">
        <Handler lines={brief.pre} reaction={reaction} />

        <div className="play-main">
          <MemoryGrid
            controller={c}
            chip={chip}
            attackerRows={guided ? TUTORIAL_ROWS : level.attackerRows}
            onRowPick={(r) => c.addRow(r)}
          />
          <PatternBar controller={c} />
          <Controls controller={c} minimal={guided} />
          {!conceded && !guided && (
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
          {guided && (
            <Coach
              step={tut.step}
              controller={c}
              onNext={tut.next}
              onFinish={() => endTutorial('.result .btn.primary')}
              onSkip={() => endTutorial('button.row-btn')}
            />
          )}
          {!guided && <StatsPanel controller={c} showDefense={defended} />}
          {!guided && defended && <DefenseInternals controller={c} />}
          {!guided && (
            <section className="panel hint">
              <button type="button" className="link-btn" aria-expanded={showHint} onClick={() => setShowHint((v) => !v)}>
                {showHint ? 'Hide hint' : 'Show hint'}
              </button>
              {showHint && <p>{level.hint}</p>}
            </section>
          )}
          {!guided && <ShortcutLegend />}
        </aside>
      </div>
      {guided && <Spotlight step={tut.step} controller={c} />}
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
