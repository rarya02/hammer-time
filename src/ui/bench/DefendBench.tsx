import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { earnedByWin } from '../../game/achievements';
import { explainBreach } from '../../game/explain';
import { briefFor, chipFor } from '../../game/story';
import { PARA_SEEDS, evaluateDefense, type DefendLevel, type DefenseVerdict } from '../../levels';
import { Simulation, type DefenseInternals, type DefenseSpec } from '../../sim';
import { Announcer } from '../Announcer';
import { DefenseControls } from '../DefenseControls';
import { describeDefense, pct } from '../format';
import { useGame } from '../game';
import { prefersReducedMotion } from '../motion';
import { sfx } from '../sound';
import { useController } from '../useController';
import { useShortcuts } from '../useShortcuts';
import { BenchFrame } from './BenchFrame';
import { BOOT_DONE, Board, useBoot } from './Board';
import { ContractSlip, ResultSheet } from './ContractSheet';
import { Deck } from './Deck';
import { DefenseTable, DefenseUnit } from './DefenseUnit';
import { Intercom, type Mood } from './Intercom';
import { Readout } from './Readout';
import { TracePlot } from './TracePlot';
import { CountersUnit, ScopeUnit } from './Units';
import { useHints } from './useHints';

interface Props {
  level: DefendLevel;
  number: number;
  hasNext: boolean;
  /** The last contract: its Next closes Act 2. */
  last?: boolean;
  onNext: () => void;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

type Result =
  | { kind: 'none' }
  | { kind: 'held'; verdict: DefenseVerdict }
  | { kind: 'breach'; row: number; tick: number; internals: DefenseInternals | null }
  | { kind: 'seeds'; verdict: DefenseVerdict };

/** An Act 2 contract on the bench: a scripted attacker hammers the chip, and the player picks and tunes its defense. */
export function DefendBench({ level, number, hasNext, last = false, onNext }: Props) {
  const game = useGame();
  const progress = game.progress[level.id];
  const [spec, setSpec] = useState<DefenseSpec>(level.startDefense);
  const factory = useCallback(() => new Simulation(level.sim, spec), [level, spec]);
  const c = useController(
    factory,
    { budget: level.tickBudget, target: level.target, lockedPattern: level.attackPattern, stopOnAnyFlip: true },
    level.id,
  );
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const boot = useBoot();
  const [result, setResult] = useState<Result>({ kind: 'none' });
  const lastFlip = useRef(-1);
  const hintsUsedRef = useRef(false);
  const chip = chipFor(level.id);
  const brief = briefFor(level.id);

  // A new defense means a fresh run.
  useEffect(() => {
    c.rebuild(factory);
    setResult({ kind: 'none' });
  }, [c, factory]);

  useEffect(() => {
    let n = 0;
    return c.onTickEvents((events, quiet) => {
      for (const e of events) if (e.type === 'flip') lastFlip.current = e.row;
      if (quiet) return;
      for (const e of events) {
        if (e.type === 'activate') {
          sfx.hit(1 - c.lockFraction());
          if (c.speed < 30 || ++n % 4 === 0) sfx.leak(0.6);
        } else if (e.type === 'fullRefresh' || (e.type === 'defenseRefresh' && e.row === level.target.row)) sfx.refresh();
        else if (e.type === 'flip') sfx.flip();
      }
    });
  }, [c, level]);

  // The visible run uses the level's own coin sequence. When it survives, the defense is judged
  // properly: sizing against the attack class, and PARA on every coin sequence.
  useEffect(
    () =>
      c.onOutcome((o) => {
        if (o === 'breached') {
          game.failed(level.id);
          setResult({ kind: 'breach', row: lastFlip.current, tick: c.sim.currentTick, internals: c.beforeLastTick });
          return;
        }
        if (o !== 'exhausted' || c.sim.stats.flips > 0) return;
        const verdict = evaluateDefense(level, spec);
        if (verdict.held) {
          game.record(level.id, { completed: true, stars: verdict.stars, ...(verdict.sizing.sound ? { bestOverhead: verdict.overheadPct } : {}) });
          game.award(earnedByWin({ levelId: level.id, hintsUsed: hintsUsedRef.current, guided: false }));
          setResult({ kind: 'held', verdict });
        } else {
          game.failed(level.id);
          setResult({ kind: 'seeds', verdict });
        }
      }),
    [c, level, spec],
  );

  const retry = () => {
    setResult({ kind: 'none' });
    c.reset();
  };

  const failedRuns = progress?.failedRuns ?? 0;
  const hints = useHints(level.id, level.hint, failedRuns, () => {
    setSpec(level.reference);
    setResult({ kind: 'none' });
  });

  hintsUsedRef.current = hints.used;
  const sheetOpen = result.kind !== 'none';
  useShortcuts(
    {
      ' ': () => c.toggle(),
      s: () => c.stepOnce(),
      r: () => c.reset(),
      f: () => c.skipToEnd(),
      h: () => hints.next(),
    },
    !sheetOpen,
  );

  const stats = c.sim.stats;
  const until = c.sim.ticksUntilRefresh;
  const live = c.running || c.sim.currentTick > 0;
  const on = (step: number) => boot >= step;
  const held = result.kind === 'held';
  const mood: Mood = held ? 'win' : result.kind !== 'none' ? 'fail' : c.running && c.lockFraction() < 0.35 ? 'tense' : 'idle';
  const outcomeLines = held ? brief.win : result.kind !== 'none' ? brief.fail : [];
  const reaction = useMemo(() => [...hints.lines, ...outcomeLines], [hints.lines.join('|'), outcomeLines.join('|')]);
  const label = `Contract ${pad2(number)} / ${chip.code} ${chip.name}`;
  const delay = reduced ? 0 : 450;
  const plot = <TracePlot trace={c.trace} budget={level.tickBudget} refreshInterval={c.sim.config.refreshInterval} />;

  let sheet = null;
  if (result.kind === 'held') {
    const v = result.verdict;
    sheet = (
      <ResultSheet
        key="held"
        tone="good"
        stamp="HELD"
        status="HELD"
        label={label}
        chip={chip}
        delay={delay}
        facts={[
          ['Flips', '0'],
          ['Overhead', `${pct(v.overheadPct)}${spec.id === 'para' ? ` (average of ${PARA_SEEDS} coin sequences, all held)` : ''}`],
          ['Par', `${level.par}%`],
        ]}
        stars={[
          { got: true, label: 'No bit flipped' },
          { got: v.stars >= 2, label: `Overhead within ${level.par * 2}%` },
          { got: v.stars >= 3, label: `At par, sized for any ${level.attackClass.name} attacker` },
        ]}
        caveat={
          !v.sizing.sound ? (
            <p className="sheet-reason">
              Held, but a different attacker would get through. {v.sizing.reason} Undersized defenses are capped at 2 stars.
            </p>
          ) : null
        }
        debrief={level.debrief}
        note={brief.win}
        actions={
          <>
            {hasNext && (
              <button type="button" className="key primary" onClick={onNext}>
                {last ? 'Close Act 2' : 'Next contract'}
              </button>
            )}
            <button type="button" className={`key ${hasNext ? '' : 'primary'}`} onClick={retry}>
              {v.stars === 3 ? 'Run it again' : 'Defend for less'}
            </button>
          </>
        }
      />
    );
  } else if (result.kind === 'breach' || result.kind === 'seeds') {
    const reason =
      result.kind === 'breach'
        ? explainBreach(level, spec, result.row, result.tick, result.internals)
        : `This run held, but PARA broke on ${result.verdict.breachedRuns} of ${PARA_SEEDS} other coin sequences. A defense has to hold every time, so this counts as a breach.`;
    sheet = (
      <ResultSheet
        key={result.kind}
        tone="bad"
        stamp="BREACHED"
        status="BREACH"
        label={label}
        chip={chip}
        delay={result.kind === 'breach' && !reduced ? 1100 : delay}
        facts={[
          ['Defense', describeDefense(spec)],
          ['Flips', result.kind === 'breach' ? `row ${pad2(result.row)} on tick ${result.tick}` : `on ${result.verdict.breachedRuns} of ${PARA_SEEDS} coin sequences`],
        ]}
        reason={reason}
        evidence={
          <>
            {plot}
            {result.kind === 'breach' && result.internals && result.internals.id !== 'none' && (
              <div className="evidence-table">
                <p className="evidence-cap">The defense just before the flip</p>
                <DefenseTable info={result.internals} />
              </div>
            )}
          </>
        }
        note={brief.fail}
        actions={
          <button type="button" className="key primary" onClick={retry}>
            Adjust and retry
          </button>
        }
      />
    );
  }

  return (
    <BenchFrame
      className={`${on(BOOT_DONE) ? 'booted' : 'booting'} ${live ? 'is-live' : ''}`}
      mainClass="with-bay defended"
      levelId={level.id}
      slip={
        <ContractSlip
          title={`Contract ${pad2(number)}: ${level.title}`}
          chip={chip}
          goal={
            <>
              Stop every flip. Par: {level.par}% overhead.
              {progress?.bestOverhead !== undefined && <> Your best: {pct(progress.bestOverhead)}.</>}
            </>
          }
          best={progress?.stars}
        />
      }
      overlay={sheet}
    >
      <Announcer controller={c} />
      <h1 className="visually-hidden">
        Contract {number}: {level.title}
      </h1>
      <Readout controller={c} />

      <section className="unit bay" aria-label="Defense">
        <span className="screw tl" aria-hidden="true" />
        <span className="screw tr" aria-hidden="true" />
        <DefenseControls spec={spec} allowed={level.allowedDefenses} onChange={setSpec} idPrefix={level.id} disabled={c.running} />
      </section>

      <div className="bench-col left">
        <Board controller={c} chip={chip} boot={boot} scripted={level.attackPattern} />
        <Deck controller={c} />
      </div>

      <div className="bench-col right">
      <ScopeUnit controller={c} on={on(2)} />
      <aside className="rack" aria-label="Instruments">
        <CountersUnit
          on={on(3)}
          cells={[
            { label: 'Tick', value: String(c.sim.currentTick).padStart(3, '0') },
            { label: 'Refresh in', value: String(until).padStart(2, '0'), color: '#ffb547' },
            { label: 'Overhead', value: String(Math.min(999, Math.round(stats.overheadPct))).padStart(3, ' '), color: '#7dffb0', note: `% / par ${level.par}` },
          ]}
        />
        <DefenseUnit info={c.sim.defense.inspect()} on={on(3)} />
        <Intercom lines={brief.pre} reaction={reaction} mood={mood} on={on(4)} actions={hints.buttons} />
      </aside>
      </div>
    </BenchFrame>
  );
}
