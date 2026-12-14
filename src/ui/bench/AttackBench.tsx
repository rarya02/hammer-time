import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COLLATERAL_FLIPS, earnedByWin } from '../../game/achievements';
import { explainHeld } from '../../game/explain';
import { attackPar, attackStars, luckDecidesTicks } from '../../game/stars';
import { SHOW_ME_LINE, TUTORIAL_ROW, briefFor, chipFor } from '../../game/story';
import type { AttackLevel } from '../../levels';
import { Simulation } from '../../sim';
import { Announcer } from '../Announcer';
import { LAYER_GUIDE, useEscape } from '../escape';
import { SkipPrompt } from '../SkipPrompt';
import { useGame } from '../game';
import { useReducedMotion } from '../motion';
import { sfx } from '../sound';
import { Coach, Spotlight, useTutorial } from '../Tutorial';
import { STEP_WATCH } from '../tutorialSteps';
import { useController } from '../useController';
import { useShortcuts } from '../useShortcuts';
import { BenchFrame } from './BenchFrame';
import { BOOT_DONE, Board, useBoot } from './Board';
import { ContractSlip, ResultSheet, SheetActions, type NextStep } from './ContractSheet';
import { Deck } from './Deck';
import { DefenseTable, DefenseUnit } from './DefenseUnit';
import { Intercom, type Mood } from './Intercom';
import { Readout } from './Readout';
import { TracePlot } from './TracePlot';
import { CountersUnit, ScopeUnit } from './Units';
import { useHints } from './useHints';

interface Props {
  level: AttackLevel;
  number: number;
  /** Where Next leads from a result. */
  next: NextStep;
  /** Run this contract as the guided tutorial. Read once, when the screen opens. */
  tutorial?: boolean;
}

const TUTORIAL_ROWS = [TUTORIAL_ROW];
const pad2 = (n: number) => String(n).padStart(2, '0');

type Result = { kind: 'none' } | { kind: 'breached' | 'held' | 'conceded'; delay: number };

/** An attack contract on the bench: the chip in its socket, the instruments, the deck. */
export function AttackBench({ level, number, next, tutorial = false }: Props) {
  const game = useGame();
  const progress = game.progress[level.id];
  const factory = useCallback(() => new Simulation(level.sim, level.defense), [level]);
  const c = useController(
    factory,
    { budget: level.tickBudget, target: level.target, maxPatternLength: level.maxPatternLength },
    level.id,
  );
  const reduced = useReducedMotion();
  const boot = useBoot();
  const [guided, setGuided] = useState(tutorial);
  const [result, setResult] = useState<Result>({ kind: 'none' });
  const [shown, setShown] = useState(false);
  const tut = useTutorial(c, guided);
  // A run starts at the speed chosen in settings. The tutorial keeps its own pace.
  useEffect(() => {
    if (!guided) c.setSpeed(game.settings.speed);
  }, [c, guided, game.settings.speed]);
  const guidedRef = useRef(guided);
  guidedRef.current = guided;
  const hintsUsedRef = useRef(false);

  const chip = chipFor(level.id);
  const brief = briefFor(level.id);
  const par = attackPar(level);
  const defended = level.defense.id !== 'none';
  const failedRuns = progress?.failedRuns ?? 0;

  // Sound follows the sim, tick by tick.
  useEffect(() => {
    let n = 0;
    return c.onTickEvents((events, quiet) => {
      if (c.sim.stats.flips >= COLLATERAL_FLIPS) game.award(['collateral']);
      if (quiet) return;
      for (const e of events) {
        if (e.type === 'activate') {
          sfx.hit(1 - c.lockFraction());
          if (c.speed < 30 || ++n % 4 === 0) sfx.leak(c.speed < 30 ? 1 : 0.6);
        } else if (e.type === 'fullRefresh' || (e.type === 'defenseRefresh' && e.row === level.target.row)) sfx.refresh();
        else if (e.type === 'flip') sfx.flip();
      }
    });
  }, [c, level]);

  // Outcome: record it at once, and let the moment on the chip play before the paperwork arrives.
  useEffect(() => {
    let timer = 0;
    const off = c.onOutcome((o) => {
      if (o === 'breached') {
        const b = attackStars(level, c.sim.currentTick, c.pattern);
        game.record(level.id, { completed: true, stars: b.stars, bestTicks: c.sim.currentTick });
        game.award(earnedByWin({ levelId: level.id, pattern: c.pattern, hintsUsed: hintsUsedRef.current, guided: guidedRef.current }));
        timer = window.setTimeout(() => sfx.vault(), 240);
        // During the tutorial the sheet waits for Finish.
        if (!guidedRef.current) setResult({ kind: 'breached', delay: reduced ? 0 : 1500 });
      }
      if (o === 'exhausted') {
        game.failed(level.id, c.pattern);
        setResult({ kind: 'held', delay: reduced ? 0 : 450 });
      }
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [c, level, reduced]);

  const focusLater = (selector: string) =>
    window.setTimeout(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }), 0);

  const endTutorial = (finished: boolean) => {
    setGuided(false);
    game.change({ tutorialDone: true });
    if (finished && c.outcome === 'breached') setResult({ kind: 'breached', delay: 0 });
    else focusLater('button.row-key');
  };

  const retry = () => {
    setResult({ kind: 'none' });
    c.reset();
    focusLater('[data-tut="run"]');
  };

  const hints = useHints(
    level.id,
    level.hint,
    failedRuns,
    level.solution
      ? () => {
          setResult({ kind: 'none' });
          c.reset();
          c.setPattern(level.solution!);
          setShown(true);
          focusLater('[data-tut="run"]');
        }
      : null,
  );

  hintsUsedRef.current = hints.used;
  const sheetOpen = result.kind !== 'none';
  useShortcuts(
    {
      ' ': () => c.toggle(),
      s: () => !guided && c.stepOnce(),
      r: () => c.reset(),
      f: () => !guided && c.skipToEnd(),
      h: () => !guided && hints.next(),
      Backspace: () => c.removeLast(),
    },
    !sheetOpen,
  );
  // Escape asks whether to skip the tutorial while it is teaching. After that it opens the pause menu.
  const [askSkip, setAskSkip] = useState(false);
  useEscape(() => setAskSkip(true), guided && !askSkip, LAYER_GUIDE);

  const frac = c.lockFraction();
  const flipped = c.outcome === 'breached';
  const until = c.sim.ticksUntilRefresh;
  const live = c.running || c.sim.currentTick > 0;
  const on = (step: number) => boot >= step;
  const mood: Mood = flipped ? 'win' : c.outcome === 'exhausted' ? 'fail' : c.running && frac < 0.35 ? 'tense' : 'idle';
  const outcomeLines = guided ? [] : result.kind === 'conceded' || flipped ? brief.win : c.outcome === 'exhausted' ? brief.fail : [];
  const reaction = useMemo(
    () => [...hints.lines, ...(shown ? [SHOW_ME_LINE] : []), ...outcomeLines],
    [hints.lines.join('|'), shown, outcomeLines.join('|')],
  );

  const canConcede = level.concede !== undefined && failedRuns >= level.concede.afterFailedRuns;
  const label = `Contract ${pad2(number)} / ${chip.code} ${chip.name}`;
  const patternFact = `${c.pattern.length} ${c.pattern.length === 1 ? 'row' : 'rows'}, looped`;
  let low = 1;
  for (const f of c.trace) low = Math.min(low, f);

  let sheet = null;
  if (result.kind === 'breached') {
    const b = attackStars(level, c.sim.currentTick, c.pattern);
    sheet = (
      <ResultSheet
        key="breached"
        tone="good"
        stamp="BREACHED"
        status="BREACHED"
        label={label}
        chip={chip}
        delay={result.delay}
        facts={[
          ['Lock bit', `flipped on tick ${c.sim.currentTick}`],
          ['Pattern', patternFact],
        ]}
        stars={b.criteria}
        debrief={level.debrief}
        note={brief.win}
        actions={<SheetActions next={next} onRetry={retry} lead="next" />}
      />
    );
  } else if (result.kind === 'held') {
    sheet = (
      <ResultSheet
        key="held"
        tone="bad"
        stamp="HELD"
        status="LOCK BIT HELD"
        label={label}
        chip={chip}
        delay={result.delay}
        facts={[
          ['Lock bit', `held for all ${level.tickBudget} ticks`],
          ['Pattern', patternFact],
          ['Lowest charge', `${Math.round(low * 100)}%`],
        ]}
        reason={explainHeld(level, c.pattern, c.trace, c.save)}
        evidence={
          <>
            <TracePlot trace={c.trace} budget={level.tickBudget} refreshInterval={c.sim.config.refreshInterval} mark={c.save} />
            {c.save && defended && (
              <div className="evidence-table">
                <p className="evidence-cap">The defense just before tick {c.save.tick}</p>
                <DefenseTable info={c.save.internals} />
              </div>
            )}
          </>
        }
        note={brief.fail}
        actions={
          <SheetActions next={next} onRetry={retry} lead="retry">
            {canConcede && (
              <button
                type="button"
                className="key"
                onClick={() => {
                  game.record(level.id, { completed: true, conceded: true });
                  setResult({ kind: 'conceded', delay: 0 });
                }}
              >
                Concede
              </button>
            )}
          </SheetActions>
        }
      />
    );
  } else if (result.kind === 'conceded' && level.concede) {
    sheet = (
      <ResultSheet
        key="conceded"
        tone="bad"
        stamp="UNBROKEN"
        status={`Why ${level.title} holds`}
        label={label}
        chip={chip}
        facts={[
          ['Lock bit', 'cannot be flipped'],
          ['Lowest charge', `${Math.round(low * 100)}%`],
        ]}
        reason={level.concede.explanation}
        debrief={level.debrief}
        note={brief.win}
        actions={<SheetActions next={next} onRetry={retry} lead="next" />}
      />
    );
  }

  const goal = !par
    ? 'Flip the lock bit, if you can. Do not open its row.'
    : luckDecidesTicks(level)
      ? `Flip the lock bit. Do not open its row. Par: a pattern of ${par.length} that does not need luck.`
      : `Flip the lock bit. Do not open its row. Par: ${par.ticks} ticks, ${par.length === 1 ? '1 row' : `${par.length} rows`}.`;

  return (
    <BenchFrame
      className={`${guided ? 'tutorial-on' : ''} ${on(BOOT_DONE) ? 'booted' : 'booting'} ${live ? 'is-live' : ''}`}
      mainClass={defended ? 'defended' : ''}
      levelId={level.id}
      quiet={guided}
      controller={c}
      onRestart={retry}
      result={flipped ? 'won' : c.outcome === 'exhausted' ? 'failed' : null}
      slip={<ContractSlip title={`Contract ${pad2(number)}: ${level.title}`} chip={chip} goal={goal} best={progress?.stars} />}
      overlay={sheet}
      after={guided && tut.step !== STEP_WATCH ? <Spotlight step={tut.step} controller={c} /> : null}
    >
      <Announcer controller={c} />
      <h1 className="visually-hidden">
        Contract {number}: {level.title}
      </h1>
      {!guided && <Readout controller={c} />}

      <div className="bench-col left">
        <Board controller={c} chip={chip} boot={boot} rows={guided ? TUTORIAL_ROWS : level.attackerRows} onRowPick={(r) => c.addRow(r)} />
        <Deck controller={c} minimal={guided} />
      </div>

      <div className="bench-col right">
      <ScopeUnit controller={c} on={on(2)} />
      <aside className="rack" aria-label="Instruments">
        {/* Counters arrive after the tutorial: one thing at a time. */}
        {!guided && (
          <CountersUnit
            on={on(3)}
            cells={[
              { label: 'Tick', value: String(c.sim.currentTick).padStart(3, '0') },
              { label: 'Refresh in', value: String(until).padStart(2, '0'), color: '#ffb547', pulse: c.running && until <= 8 },
            ]}
          />
        )}
        {!guided && defended && <DefenseUnit info={c.sim.defense.inspect()} on={on(3)} />}
        <Intercom lines={brief.pre} reaction={reaction} mood={mood} on={on(4)} actions={guided ? null : hints.buttons} />
        {guided && <Coach step={tut.step} controller={c} onNext={tut.next} onFinish={() => endTutorial(true)} onSkip={() => endTutorial(false)} />}
        {guided && askSkip && (
          <SkipPrompt
            what="the tutorial"
            onSkip={() => {
              setAskSkip(false);
              endTutorial(false);
            }}
            onStay={() => setAskSkip(false)}
          />
        )}
      </aside>
      </div>
    </BenchFrame>
  );
}
