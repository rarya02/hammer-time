import { useCallback, useEffect, useMemo, useState } from 'react';
import { briefFor, chipFor } from '../game/story';
import { PARA_SEEDS, evaluateDefense, type DefendLevel, type DefenseVerdict } from '../levels';
import { Simulation, type DefenseSpec } from '../sim';
import { Announcer } from './Announcer';
import { Controls } from './Controls';
import { DefenseControls } from './DefenseControls';
import { DefenseInternals } from './DefenseInternals';
import { pct } from './format';
import { Handler } from './Handler';
import { MemoryGrid } from './MemoryGrid';
import { PatternBar } from './PatternBar';
import type { LevelProgress } from './progress';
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
  const [verdict, setVerdict] = useState<DefenseVerdict | null>(null);

  useEffect(() => {
    setSpec(level.startDefense);
    setShowHint(false);
  }, [level]);

  // A new defense means a fresh run.
  useEffect(() => {
    c.rebuild(factory);
    setVerdict(null);
  }, [c, factory]);

  // The visible run uses the level seed. When it survives, judge the defense
  // properly: sizing against the attack class, and PARA on every seed.
  useEffect(
    () =>
      c.onOutcome((o) => {
        if (o !== 'exhausted' || c.sim.stats.flips > 0) return;
        const v = evaluateDefense(level, spec);
        setVerdict(v);
        if (v.held) {
          onResult({
            completed: true,
            stars: v.stars,
            ...(v.sizing.sound ? { bestOverhead: v.overheadPct } : {}),
          });
        }
      }),
    [c, level, spec, onResult],
  );

  useShortcuts({
    ' ': () => c.toggle(),
    s: () => c.stepOnce(),
    r: () => c.reset(),
    f: () => c.skipToEnd(),
    h: () => setShowHint((v) => !v),
  });

  const stats = c.sim.stats;
  const finished = c.outcome === 'exhausted' && stats.flips === 0 && verdict !== null;
  const held = finished && verdict.held;
  const seedBreach = finished && !verdict.held;
  const stars = held ? verdict.stars : 0;
  const isPara = spec.id === 'para';
  const chip = chipFor(level.id);
  const brief = briefFor(level.id);
  const reaction = useMemo(
    () => (held ? brief.win : c.outcome === 'breached' || seedBreach ? brief.fail : []),
    [brief, held, seedBreach, c.outcome],
  );

  return (
    <div className="screen play">
      <Announcer controller={c} />
      <header className="level-head">
        <p className="eyebrow">
          Design <b>{String(number).padStart(2, '0')}</b> <span className="sep">/</span>{' '}
          <b>
            {chip.code} {chip.name}
          </b>{' '}
          <span className="sep">/</span> par {level.par}% overhead
          {progress?.bestOverhead !== undefined && (
            <>
              {' '}
              <span className="sep">/</span> your best {pct(progress.bestOverhead)}
            </>
          )}
        </p>
        <h2>{level.title}</h2>
      </header>

      <div className="play-grid">
        <Handler lines={brief.pre} reaction={reaction} />

        <div className="play-main">
          <MemoryGrid controller={c} chip={chip} attackerRows={level.attackPattern} scripted />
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
          {seedBreach && (
            <section className="panel result lose" aria-label="Breach on other seeds">
              <p className="banner lose">BREACH</p>
              <p>
                This run held, but PARA broke in <strong>{verdict.breachedRuns} of {PARA_SEEDS}</strong> runs with
                different coin flips. A defense has to hold every time, so this counts as a breach.
              </p>
            </section>
          )}
          {held && (
            <section className={`panel result ${verdict.sizing.sound ? 'win' : 'caveat'}`} aria-label="Defense held">
              <p className={`banner ${verdict.sizing.sound ? '' : 'caveat'}`}>HELD</p>
              <p>
                Zero flips at <strong>{pct(verdict.overheadPct)}</strong> overhead
                {isPara ? ` (average of ${PARA_SEEDS} runs, all held)` : ''}.{' '}
                <span className="stars" aria-label={`${stars} of 3 stars`}>
                  {'★'.repeat(stars)}
                  <span className="muted">{'☆'.repeat(3 - stars)}</span>
                </span>
              </p>
              {!verdict.sizing.sound && (
                <div className="caveat-box">
                  <p>
                    <strong>Held, but a different attacker would get through.</strong> {verdict.sizing.reason}
                  </p>
                  <p className="muted small">Undersized defenses are capped at 2 stars.</p>
                </div>
              )}
              <p className="muted small">
                {stars === 3
                  ? 'At or under par.'
                  : verdict.sizing.sound
                    ? `Par is ${level.par}%. Can you defend for less?`
                    : `Par is ${level.par}%. Size the defense for any ${level.attackClass.name} attacker to earn 3 stars.`}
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
