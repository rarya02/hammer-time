import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { calloutsFor, learnedByOpening, type Mechanic } from '../../game/mechanics';
import { ATTACK_LEVELS } from '../../levels';
import { useGame } from '../game';
import { useShortcuts } from '../useShortcuts';
import { ManualDialog } from './FieldManual';

/** Dust in the lamp light: where each mote starts, how long it takes to drift. */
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

export function BenchBackdrop() {
  return (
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
  );
}

interface Props {
  /** Extra classes on the bench: tutorial-on, is-live, booting. */
  className?: string;
  mainClass?: string;
  /** The level on the bench, for one time callouts. Omit for screens with nothing new to announce. */
  levelId?: string;
  /** No callouts while the tutorial is teaching. */
  quiet?: boolean;
  /** The paper at the top of the bench: the contract. */
  slip: ReactNode;
  /** A sheet laid over the bench. While it is there the bench behind it is inert. */
  overlay?: ReactNode;
  /** Drawn over everything: the tutorial spotlight. */
  after?: ReactNode;
  children: ReactNode;
}

const FIRST = ATTACK_LEVELS[0].id;

/** The bench every level is played on: backdrop, the strip of paper along the top, and the Field Manual. */
export function BenchFrame({ className = '', mainClass = '', levelId, quiet = false, slip, overlay, after, children }: Props) {
  const game = useGame();
  const [manual, setManual] = useState(false);
  const [bannerGone, setBannerGone] = useState(false);
  // What is new on this level, decided once when it is opened.
  const due = useMemo<Mechanic[]>(() => (levelId ? calloutsFor(levelId, game.settings.seen) : []), [levelId]);
  const [dismissed, setDismissed] = useState(0);
  const callout = quiet ? undefined : due[dismissed];

  useEffect(() => {
    if (levelId) game.learn(learnedByOpening(levelId));
  }, [levelId]);

  // Dismissing hands focus back to the page, so the next Tab reaches the chip.
  const dismiss = () => {
    setDismissed((n) => n + 1);
    window.setTimeout(() => document.getElementById('main')?.focus({ preventScroll: true }), 0);
  };
  useShortcuts(
    {
      m: () => setManual(true),
      // Enter on a focused control still does what that control does; only a free Enter dismisses.
      ...(callout ? { Escape: dismiss, Enter: dismiss } : {}),
    },
    !manual && !overlay,
  );

  const hasCleared = Object.values(game.progress).some((p) => p.completed);
  const newHere = levelId !== FIRST && game.tutorialOnOffer && !hasCleared && !bannerGone;

  return (
    <div className={`bench ${className}`}>
      <BenchBackdrop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="bench-top">
        <a className="dymo back" href="#/bench">
          <span aria-hidden="true">{'◂'}</span> Bench
        </a>
        {slip}
        <div className="bench-top-right">
          <button type="button" className="dymo manual-btn" onClick={() => setManual(true)} aria-keyshortcuts="M">
            Manual
          </button>
          <a className="plate" href="#/">
            Hammer Time
          </a>
        </div>
      </header>

      {newHere && (
        <p className="paper note-strip new-here">
          <span>
            New here? <a href={`#/attack/${FIRST}`}>Play the tutorial</a>. It takes under a minute.
          </span>
          <button type="button" className="note-x" aria-label="Dismiss" onClick={() => setBannerGone(true)}>
            {'✕'}
          </button>
        </p>
      )}
      <main id="main" className={`bench-main ${mainClass}`} tabIndex={-1} inert={!!overlay}>
        {/* The first thing in the page after the header, so it is the next Tab stop when a level opens. */}
        {callout && (
          <aside className="paper note-strip callout" aria-label="New on this chip">
            <span className="callout-tag">New</span>
            <p>
              <b>{callout.title}.</b> {callout.line}
            </p>
            <span className="callout-filed">Filed in the Field Manual.</span>
            <button type="button" className="key small" onClick={dismiss}>
              Got it <kbd className="keycap">Esc</kbd>
            </button>
          </aside>
        )}
        {children}
      </main>

      {overlay}
      {after}
      {manual && <ManualDialog onClose={() => setManual(false)} />}
    </div>
  );
}
