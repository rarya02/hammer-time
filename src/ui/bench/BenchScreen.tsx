import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { explainHeld } from '../../game/explain';
import { attackPar, attackStars } from '../../game/stars';
import { TUTORIAL_ROW, VENDOR, briefFor, chipFor } from '../../game/story';
import type { AttackLevel } from '../../levels';
import { Simulation } from '../../sim';
import { Announcer } from '../Announcer';
import { prefersReducedMotion } from '../motion';
import type { LevelProgress } from '../progress';
import { sfx, startAmbient, stopAmbient } from '../sound';
import { Coach, Spotlight, useTutorial } from '../Tutorial';
import { STEP_WATCH } from '../tutorialSteps';
import { useController } from '../useController';
import { useShortcuts } from '../useShortcuts';
import { ContractSlip, ResultSheet } from './ContractSheet';
import { Deck } from './Deck';
import type { DieFx } from './die';
import { DieCanvas } from './DieCanvas';
import { Intercom, type Mood } from './Intercom';
import { Probe } from './Probe';
import { Scope } from './Scope';
import { SevenSeg } from './SevenSeg';

interface Props {
  level: AttackLevel;
  number: number;
  progress: LevelProgress | undefined;
  hasNext: boolean;
  /** Run this contract as the guided tutorial. Read once, when the screen opens. */
  tutorial?: boolean;
  muted: boolean;
  onToggleSound: () => void;
  onTutorialDone?: () => void;
  onComplete: (update: LevelProgress) => void;
  onFailedRun: () => void;
  onNext: () => void;
}

const TUTORIAL_ROWS = [TUTORIAL_ROW];
/** Dust in the lamp light: where each mote starts, how far it drifts, how long it takes. */
const MOTES = [
  [22, 30, 26, 0],
  [34, 62, 34, -9],
  [47, 44, 22, -4],
  [58, 70, 30, -15],
  [28, 52, 38, -21],
  [41, 24, 28, -12],
  [52, 56, 24, -7],
  [15, 44, 32, -18],
].map(([x, y, d, delay]) => ({ left: `${x}%`, top: `${y}%`, animationDuration: `${d}s`, animationDelay: `${delay}s` }));
/** Power-on order: chip seated, scope, counters, intercom, probe down. */
const BOOT_DONE = 5;
const BOOT_AT = [520, 860, 1120, 1380, 1700];

/** A contract played on the bench: the chip in its socket, the instruments, the deck. */
export function BenchScreen({
  level,
  number,
  progress,
  hasNext,
  tutorial = false,
  muted,
  onToggleSound,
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
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [boot, setBoot] = useState(reduced ? BOOT_DONE : 0);
  const [guided, setGuided] = useState(tutorial);
  const [sheet, setSheet] = useState<'none' | 'breached' | 'held'>('none');
  const tut = useTutorial(c, guided);
  const boardRef = useRef<HTMLElement>(null);
  const fxRef = useRef<DieFx | null>(null);
  const guidedRef = useRef(guided);
  guidedRef.current = guided;

  const chip = chipFor(level.id);
  const brief = briefFor(level.id);
  const par = attackPar(level);

  // Load ceremony: the chip drops into the socket, then the instruments come on one by one.
  useEffect(() => {
    startAmbient();
    if (reduced) return stopAmbient;
    const timers = BOOT_AT.map((ms, i) =>
      window.setTimeout(() => {
        setBoot(i + 1);
        if (i === 0) {
          sfx.seat();
          if (fxRef.current) fxRef.current.shake = 5;
        } else sfx.power(i);
      }, ms),
    );
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      stopAmbient();
    };
  }, [reduced]);

  // Sound follows the sim, tick by tick.
  useEffect(() => {
    let n = 0;
    return c.onTickEvents((events, quiet) => {
      if (quiet) return;
      for (const e of events) {
        if (e.type === 'activate') {
          sfx.hit(1 - c.lockFraction());
          if (c.speed < 30 || ++n % 4 === 0) sfx.leak(c.speed < 30 ? 1 : 0.6);
        } else if (e.type === 'fullRefresh') sfx.refresh();
        else if (e.type === 'flip') sfx.flip();
      }
    });
  }, [c]);

  // Outcome: record it, then let the moment play before the paperwork arrives.
  useEffect(() => {
    const timers: number[] = [];
    const off = c.onOutcome((o) => {
      if (o === 'breached') {
        const b = attackStars(level, c.sim.currentTick, c.pattern.length);
        onComplete({ completed: true, stars: b.stars });
        timers.push(window.setTimeout(() => sfx.vault(), 240));
        // During the tutorial the sheet waits for Finish.
        if (!guidedRef.current) timers.push(window.setTimeout(() => setSheet('breached'), reduced ? 200 : 1500));
      }
      if (o === 'exhausted') {
        onFailedRun();
        timers.push(window.setTimeout(() => setSheet('held'), reduced ? 100 : 450));
      }
    });
    return () => {
      off();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [c, level, onComplete, onFailedRun, reduced]);

  // The sheet's first key takes focus, so Enter moves on.
  useEffect(() => {
    if (sheet === 'none') return;
    const id = window.setTimeout(() => document.querySelector<HTMLElement>('.sheet-actions .key')?.focus({ preventScroll: true }), 80);
    return () => window.clearTimeout(id);
  }, [sheet]);

  const endTutorial = (finished: boolean) => {
    setGuided(false);
    onTutorialDone?.();
    if (finished && c.outcome === 'breached') setSheet('breached');
    else window.setTimeout(() => document.querySelector<HTMLElement>('button.row-key')?.focus({ preventScroll: true }), 0);
  };

  const retry = () => {
    setSheet('none');
    c.reset();
    window.setTimeout(() => document.querySelector<HTMLElement>('[data-tut="run"]')?.focus({ preventScroll: true }), 0);
  };

  const sheetOpen = sheet !== 'none';
  useShortcuts(
    {
      ' ': () => c.toggle(),
      s: () => !guided && c.stepOnce(),
      r: () => c.reset(),
      f: () => !guided && c.skipToEnd(),
      Backspace: () => c.removeLast(),
      Escape: () => guided && endTutorial(false),
    },
    !sheetOpen,
  );

  const frac = c.lockFraction();
  const flipped = c.outcome === 'breached';
  const pct = Math.round(frac * 100);
  const until = c.sim.ticksUntilRefresh;
  const live = c.running || c.sim.currentTick > 0;
  const on = (step: number) => boot >= step;
  const mood: Mood = flipped ? 'win' : c.outcome === 'exhausted' ? 'fail' : c.running && frac < 0.35 ? 'tense' : 'idle';
  const reaction = useMemo(
    () => (guided ? [] : flipped ? brief.win : c.outcome === 'exhausted' ? brief.fail : []),
    [brief, c.outcome, flipped, guided],
  );
  const breakdown = flipped ? attackStars(level, c.sim.currentTick, c.pattern.length) : null;
  const reason = sheet === 'held' ? explainHeld(level, c.pattern, c.trace, c.sim.config.refreshInterval) : undefined;

  return (
    <div className={`bench ${guided ? 'tutorial-on' : ''} ${on(BOOT_DONE) ? 'booted' : 'booting'} ${live ? 'is-live' : ''}`}>
      <div className="bench-bg" aria-hidden="true">
        <svg className="grain" width="100%" height="100%">
          <filter id="bench-grain">
            <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" />
            <feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .9 0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#bench-grain)" />
        </svg>
        <span className="lamp" />
        {MOTES.map((m, i) => (
          <i key={i} className="mote" style={m} />
        ))}
      </div>

      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="bench-top">
        <a className="dymo back" href="#/bench">
          <span aria-hidden="true">{'◂'}</span> Bench
        </a>
        <ContractSlip number={number} chip={chip} parTicks={par?.ticks ?? null} best={progress?.stars} />
        <a className="plate" href="#/">
          Hammer Time
        </a>
      </header>

      <main id="main" className="bench-main" tabIndex={-1} inert={sheetOpen}>
        <Announcer controller={c} />
        <h1 className="visually-hidden">
          Contract {number}: {level.title}
        </h1>
        <dl className="visually-hidden bench-readout">
          <dt>Tick</dt>
          <dd>
            {c.sim.currentTick} of {level.tickBudget}
          </dd>
          <dt>Next refresh</dt>
          <dd>in {until} ticks</dd>
          <dt>Lock bit charge</dt>
          <dd>{flipped ? 'flipped' : `${pct} percent`}</dd>
        </dl>

        <section className="board" ref={boardRef} aria-label="Chip under test">
          <span className="screw tl" aria-hidden="true" />
          <span className="screw tr" aria-hidden="true" />
          <span className="screw bl" aria-hidden="true" />
          <span className="screw br" aria-hidden="true" />
          <div className="board-strip">
            <span className="silkscreen">{VENDOR.mark} eval board / rev C</span>
            <span className="board-leds silkscreen" aria-hidden="true">
              <i className={`led ${on(1) ? 'green' : ''}`} /> Pwr
              <i className={`led ${c.running ? 'amber' : ''}`} /> Hammer
              <i className={`led ${flipped ? 'red' : ''}`} /> Flip
            </span>
            <div
              className={`lockled ${on(3) ? 'is-on' : ''} ${flipped ? 'open' : pct < 30 && c.running ? 'low' : ''}`}
              role="meter"
              aria-label="Lock bit charge"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-valuetext={flipped ? 'Flipped' : `${pct} percent left before it flips`}
              data-tut="meter"
            >
              <span className="silkscreen">Lock charge</span>
              <span className="window">
                <SevenSeg value={flipped ? 'OPEN' : String(pct).padStart(3, ' ')} on={on(3)} className="big" />
              </span>
              <span className="silkscreen unit-mark">{flipped ? '' : '%'}</span>
            </div>
          </div>

          <div className="socket">
            <span className="lever" aria-hidden="true" />
            <div className={`pkg2 ${on(1) ? 'seated' : ''}`} data-tut="pkg">
              <span className="pins top" aria-hidden="true" />
              <span className="pins bot" aria-hidden="true" />
              <p className="etch" aria-hidden="true">
                <b>{VENDOR.mark}</b> <b>{chip.code} {chip.name}</b>
                <span>512 bit / {chip.year}</span>
              </p>
              <div className="cavity">
                <DieCanvas
                  controller={c}
                  addableRows={guided ? TUTORIAL_ROWS : level.attackerRows}
                  onRowPick={(r) => {
                    sfx.click();
                    c.addRow(r);
                  }}
                  shakeRef={boardRef}
                  fxRef={fxRef}
                />
                <Probe controller={c} down={on(BOOT_DONE) && !live} />
              </div>
              <p className="etch foot" aria-hidden="true">
                <span>Vault grade / lid removed for audit</span>
              </p>
            </div>
          </div>
        </section>

        <aside className="rack" aria-label="Instruments">
          <section className={`unit scope ${on(2) ? 'is-on' : ''}`} aria-label="Oscilloscope">
            <span className="screw tl" aria-hidden="true" />
            <span className="screw tr" aria-hidden="true" />
            <h2 className="legend">Lock bit charge</h2>
            <Scope controller={c} on={on(2)} />
            <div className="scope-foot" aria-hidden="true">
              <i className="knob" />
              <i className="knob k2" />
              <span className="dymo small">Flip at the line</span>
              <span className="lamp-row">
                <i className={`led ${c.running ? 'green' : ''}`} /> Trig
              </span>
            </div>
          </section>

          {/* Counters arrive after the tutorial: one thing at a time. */}
          {!guided && (
          <section className={`unit counters ${on(3) ? 'is-on' : ''}`} aria-label="Counters">
            <div>
              <h2 className="legend">Tick</h2>
              <span className="window">
                <SevenSeg value={String(c.sim.currentTick).padStart(3, '0')} on={on(3)} />
              </span>
            </div>
            <div className={c.running && until <= 8 ? 'pulse' : ''}>
              <h2 className="legend">Refresh in</h2>
              <span className="window">
                <SevenSeg value={String(until).padStart(2, '0')} color="#ffb547" on={on(3)} />
              </span>
            </div>
          </section>
          )}

          <Intercom lines={brief.pre} reaction={reaction} mood={mood} on={on(4)} />
          {guided && (
            <Coach
              step={tut.step}
              controller={c}
              onNext={tut.next}
              onFinish={() => endTutorial(true)}
              onSkip={() => endTutorial(false)}
            />
          )}
        </aside>

        <Deck controller={c} minimal={guided} muted={muted} onToggleSound={onToggleSound} />
      </main>

      {sheetOpen && (
        <div className="sheet-layer">
          <ResultSheet
            kind={sheet === 'breached' ? 'breached' : 'held'}
            number={number}
            chip={chip}
            ticks={c.sim.currentTick}
            budget={level.tickBudget}
            patternLength={c.pattern.length}
            breakdown={breakdown}
            reason={reason}
            debrief={sheet === 'breached' ? level.debrief : undefined}
            note={sheet === 'breached' ? brief.win : brief.fail}
            actions={
              sheet === 'breached' ? (
                <>
                  {hasNext && (
                    <button type="button" className="key primary" onClick={onNext}>
                      Next contract
                    </button>
                  )}
                  <button type="button" className="key" onClick={retry}>
                    Replay
                  </button>
                </>
              ) : (
                <button type="button" className="key primary" onClick={retry}>
                  Try again
                </button>
              )
            }
          />
        </div>
      )}

      {guided && !(tut.step === STEP_WATCH) && <Spotlight step={tut.step} controller={c} />}
    </div>
  );
}
