import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { calloutsFor, learnedByOpening, type Mechanic } from '../../game/mechanics';
import { CHIPS } from '../../game/story';
import { ATTACK_LEVELS } from '../../levels';
import type { ContractPhase, ContractVariant } from '../contractMusic';
import type { GameController } from '../controller';
import { LAYER_NOTE, LAYER_PAGE, useEscape } from '../escape';
import { useGame } from '../game';
import { setContractIntensity, setContractMusic } from '../sound';
import { isUnlocked, placeOf } from '../unlock';
import { useShortcuts } from '../useShortcuts';
import { ManualDialog } from './FieldManual';
import { PauseMenu } from './PauseMenu';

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
  /** The contract on the bench. Omit for the sandbox. */
  levelId?: string;
  /** No callouts while the tutorial is teaching. */
  quiet?: boolean;
  /** The run on the bench: the pause menu stops it, and the music follows it. */
  controller: GameController;
  /** Start over from an empty run, with any result sheet put away. */
  onRestart: () => void;
  /** How the run ended, once it has. The music resolves on a win and drops out on a failure. */
  result?: 'won' | 'failed' | null;
  /** The paper at the top of the bench: the contract. */
  slip: ReactNode;
  /** A sheet laid over the bench. While it is there the bench behind it is inert. */
  overlay?: ReactNode;
  /** Drawn over everything: the tutorial spotlight. */
  after?: ReactNode;
  children: ReactNode;
}

const FIRST = ATTACK_LEVELS[0].id;
const WALL = ATTACK_LEVELS[ATTACK_LEVELS.length - 1].id;
const pad2 = (n: number) => String(n).padStart(2, '0');

/** What the bench offers the things on it: the pause menu, and the way to the next contract. */
interface BenchNav {
  openMenu: () => void;
}
const BenchNavContext = createContext<BenchNav | null>(null);
/** The bench's pause menu, for controls that sit on the bench itself. Null away from a bench. */
export const useBenchNav = (): BenchNav | null => useContext(BenchNavContext);

/**
 * The bench every contract is played on: backdrop, the strip along the top
 * that says where you are, the pause menu, and the Field Manual.
 */
export function BenchFrame({ className = '', mainClass = '', levelId, quiet = false, controller: c, onRestart, result = null, slip, overlay, after, children }: Props) {
  const game = useGame();
  const [manual, setManual] = useState(false);
  const [menu, setMenu] = useState(false);
  const wasRunning = useRef(false);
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

  // The pause menu. Opening it stops the run, and Resume sets it going again if it was.
  const openMenu = () => {
    wasRunning.current = c.running;
    c.pause();
    setMenu(true);
  };
  const resume = () => {
    setMenu(false);
    if (wasRunning.current) c.play();
    wasRunning.current = false;
  };
  const nav = useMemo<BenchNav>(() => ({ openMenu }), [c]);

  // Escape puts away the top-most thing: a callout before anything else on the page.
  // With nothing open, it opens the pause menu. Dialogs take it before either.
  useEscape(openMenu, !menu, LAYER_PAGE);
  useEscape(dismiss, !!callout, LAYER_NOTE);
  useShortcuts(
    {
      m: () => setManual(true),
      // Enter on a focused control still does what that control does; only a free Enter dismisses.
      ...(callout ? { Enter: dismiss } : {}),
    },
    !manual && !menu && !overlay,
  );

  // The music follows the run: a calm bed while a pattern is planned, tension while it runs,
  // thinned out while it is paused, and a resolution or a drop when it ends.
  const variant: ContractVariant = levelId === WALL ? 'wall' : levelId && placeOf(levelId)?.act === 2 ? 'defend' : 'attack';
  const phase: ContractPhase = menu
    ? 'paused'
    : result === 'won'
      ? 'won'
      : result === 'failed'
        ? 'failed'
        : c.running
          ? 'running'
          : c.sim.currentTick > 0 && !c.finished
            ? 'paused'
            : 'planning';
  useEffect(() => setContractMusic(variant, phase), [variant, phase]);
  const intensity = Math.round((1 - c.lockFraction()) * 50) / 50;
  useEffect(() => setContractIntensity(intensity), [intensity]);

  const hasCleared = Object.values(game.progress).some((p) => p.completed);
  const newHere = levelId !== FIRST && game.tutorialOnOffer && !hasCleared && !bannerGone;

  const place = levelId ? placeOf(levelId) : null;
  const chip = levelId ? CHIPS[levelId] : null;
  const where = place && chip ? `Act ${place.act} / Contract ${pad2(place.number)} / ${chip.code} ${chip.name}` : 'Sandbox / test socket';
  const step = (to: 'prev' | 'next') => {
    const level = place?.[to];
    const arrow = to === 'prev' ? '◂' : '▸';
    const word = to === 'prev' ? 'Previous' : 'Next';
    if (!place || !level) return <span className="where-step none" aria-hidden="true" />;
    const number = pad2(place.number + (to === 'prev' ? -1 : 1));
    if (!isUnlocked(level.id, game.progress, game.settings.unlockAll)) {
      return (
        <span className="where-step sealed" data-where={to} title={`Contract ${number} is sealed until this one is closed.`}>
          <span aria-hidden="true">{arrow}</span>
          <span className="visually-hidden">
            {word} contract: {number}, sealed.
          </span>
        </span>
      );
    }
    return (
      <a className="where-step" data-where={to} href={`#/${level.kind}/${level.id}`} aria-label={`${word} contract: ${number} ${CHIPS[level.id].name}`}>
        <span aria-hidden="true">{arrow}</span>
      </a>
    );
  };

  return (
    <BenchNavContext.Provider value={nav}>
      <div className={`bench ${className}`}>
        <BenchBackdrop />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="bench-top contract-top">
          <div className="bench-top-left">
            <button type="button" className="dymo menu-btn" onClick={openMenu} aria-haspopup="dialog" aria-keyshortcuts="Escape">
              <span className="menu-bars" aria-hidden="true" /> Menu
            </button>
            {/* Where you are, the way back to the map, and the contracts on either side. */}
            <nav className="where" aria-label="Where you are">
              {step('prev')}
              <ol className="crumbs">
                <li>
                  <a href="#/bench">Map</a>
                </li>
                {place && chip ? (
                  <>
                    <li>Act {place.act}</li>
                    <li aria-current="page">
                      <span className="crumb-word">Contract </span>
                      {pad2(place.number)} <b>{chip.name}</b>
                    </li>
                  </>
                ) : (
                  <li aria-current="page">Sandbox</li>
                )}
              </ol>
              {step('next')}
            </nav>
          </div>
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
        {menu && (
          <PauseMenu
            where={where}
            restartLabel={levelId ? 'Restart contract' : 'Restart the run'}
            wasRunning={wasRunning.current}
            onResume={resume}
            onRestart={() => {
              wasRunning.current = false;
              setMenu(false);
              onRestart();
            }}
            onSettings={game.openSettings}
            onManual={() => setManual(true)}
            onLeave={(hash) => {
              setMenu(false);
              game.go(hash);
            }}
          />
        )}
        {manual && <ManualDialog onClose={() => setManual(false)} />}
      </div>
    </BenchNavContext.Provider>
  );
}
