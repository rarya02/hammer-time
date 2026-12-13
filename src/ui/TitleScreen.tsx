import { useEffect, useMemo, useRef, useState } from 'react';
import { CHIPS, HANDLER, LAB, TITLE_LINES, VENDOR } from '../game/story';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { Simulation } from '../sim';
import { DieCanvas } from './bench/DieCanvas';
import { Face } from './bench/Intercom';
import { LogoCanvas } from './bench/LogoCanvas';
import { GameController } from './controller';
import { GameMenu } from './GameMenu';
import { MenuButton } from './MenuButton';
import { coarsePointer, prefersReducedMotion, useReducedMotion } from './motion';
import type { Progress } from './progress';
import { sfx, startAmbient, stopAmbient } from './sound';

interface Props {
  progress: Progress;
  /**
   * True while the bench has no power: nothing has been pressed yet, so the
   * browser will not play sound. The title waits, dark, for the first input.
   */
  off: boolean;
  /** Play opens the story first: a new player who has not been shown it. */
  introFirst: boolean;
  onOpen: (hash: string) => void;
  /** A new player's first press of Play: the story, once, and then the first contract. */
  onPlayFirst: () => void;
  onPower: () => void;
}

/** Power-on order: the lamp, the logo and the chip behind it, the menu, the handler. */
export const TITLE_BOOT_DONE = 4;
const BOOT_AT = [0, 340, 860, 1200];

/** How long after the finger lifts the menu stays out of reach. */
const TAP_GUARD_MS = 250;

/**
 * The power-on ceremony. A title that opens with power already on (a player
 * coming back from the bench, or one with sound switched off) is simply on.
 * Returns how far the ceremony has got.
 */
function useTitleBoot(off: boolean): { boot: number; ceremony: boolean; guarded: boolean } {
  const reduced = useReducedMotion();
  const [boot, setBoot] = useState(off ? 0 : TITLE_BOOT_DONE);
  const [ceremony] = useState(off);
  // The press that switches the power on must not also press whatever lights up under it:
  // a tap ends in a click wherever the finger is, and a held Enter presses the focused button.
  // So the menu stays out of reach until the finger is up, and Play is not focused until the key is.
  const held = useRef({ pointer: false, pointerAt: -Infinity, key: false });
  const [guarded, setGuarded] = useState(off);
  useEffect(() => {
    if (!ceremony) return;
    const h = held.current;
    const pointerDown = () => {
      h.pointer = true;
      h.pointerAt = performance.now();
    };
    const pointerUp = () => {
      h.pointer = false;
      h.pointerAt = performance.now();
    };
    const keyDown = () => void (h.key = true);
    const keyUp = () => void (h.key = false);
    window.addEventListener('pointerdown', pointerDown, true);
    window.addEventListener('pointerup', pointerUp, true);
    window.addEventListener('pointercancel', pointerUp, true);
    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('blur', keyUp);
    return () => {
      window.removeEventListener('pointerdown', pointerDown, true);
      window.removeEventListener('pointerup', pointerUp, true);
      window.removeEventListener('pointercancel', pointerUp, true);
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('blur', keyUp);
    };
  }, [ceremony]);
  useEffect(() => {
    if (off || !ceremony) return;
    const h = held.current;
    // Switched on by a key, or by a control activated without a pointer: nothing is in the way.
    if (!h.pointer && performance.now() - h.pointerAt > TAP_GUARD_MS) {
      setGuarded(false);
      return;
    }
    // The click of a tap follows the lift at once. A little after it, the menu is safe to open.
    let t = 0;
    const lifted = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => setGuarded(false), TAP_GUARD_MS);
    };
    if (!h.pointer) lifted();
    window.addEventListener('pointerup', lifted);
    window.addEventListener('pointercancel', lifted);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointerup', lifted);
      window.removeEventListener('pointercancel', lifted);
    };
  }, [off, ceremony]);
  useEffect(() => {
    if (off || !ceremony) return;
    let waiting = false;
    const focusNow = () => {
      window.removeEventListener('keyup', focusNow);
      document.querySelector<HTMLElement>('.title-deck .runbtn')?.focus({ preventScroll: true });
    };
    const focusPlay = () => {
      if (!held.current.key) return focusNow();
      waiting = true;
      window.addEventListener('keyup', focusNow);
    };
    const stopWaiting = () => {
      if (waiting) window.removeEventListener('keyup', focusNow);
    };
    if (reduced) {
      const t = window.setTimeout(() => {
        setBoot(TITLE_BOOT_DONE);
        sfx.power(1);
      }, 0);
      const f = window.setTimeout(focusPlay, 350);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(f);
        stopWaiting();
      };
    }
    const timers = BOOT_AT.map((ms, i) =>
      window.setTimeout(() => {
        setBoot(i + 1);
        sfx.power(i);
      }, ms),
    );
    timers.push(window.setTimeout(focusPlay, BOOT_AT[BOOT_AT.length - 1] + 200));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      stopWaiting();
    };
  }, [off, ceremony, reduced]);
  return { boot, ceremony, guarded: off || (ceremony && guarded) };
}

interface Resume {
  hash: string;
  label: string;
}

/** The next contract the player has not closed, or null when there is nothing saved or nothing left. */
export function nextContract(progress: Progress): Resume | null {
  const all = [
    ...ATTACK_LEVELS.map((l, i) => ({ id: l.id, hash: `#/attack/${l.id}`, n: `Contract ${String(i + 1).padStart(2, '0')}` })),
    ...DEFEND_LEVELS.map((l, i) => ({ id: l.id, hash: `#/defend/${l.id}`, n: `Contract ${String(ATTACK_LEVELS.length + i + 1).padStart(2, '0')}` })),
  ];
  if (!all.some((l) => progress[l.id]?.completed)) return null;
  const next = all.find((l) => !progress[l.id]?.completed);
  return next ? { hash: next.hash, label: `${next.n} / ${CHIPS[next.id]?.name ?? ''}` } : null;
}

/**
 * Attract mode: the first contract attacking itself, over and over, on a
 * chip lying on the bench behind the logo. Nothing to press. It is heard
 * faintly, as if from across the room.
 */
function useAttract(active: boolean): GameController {
  const controller = useMemo(() => {
    const level = ATTACK_LEVELS[0];
    const c = new GameController(() => new Simulation(level.sim, level.defense), {
      budget: level.tickBudget,
      target: level.target,
      maxPatternLength: level.maxPatternLength,
    });
    c.setPattern(level.solution ?? []);
    c.speed = 14;
    return c;
  }, []);

  useEffect(() => {
    if (!active || prefersReducedMotion()) return;
    const offTicks = controller.onTickEvents((events) => {
      for (const e of events) {
        if (e.type === 'activate') sfx.attractHit(1 - controller.lockFraction());
        else if (e.type === 'flip') sfx.attractFlip();
      }
    });
    let timer = window.setTimeout(() => controller.play(), 1200);
    const off = controller.onOutcome(() => {
      // Let the vault open, then start over.
      timer = window.setTimeout(() => {
        controller.reset();
        timer = window.setTimeout(() => controller.play(), 900);
      }, 3200);
    });
    return () => {
      window.clearTimeout(timer);
      off();
      offTicks();
      controller.pause();
    };
  }, [controller, active]);

  return controller;
}

export function TitleScreen({ progress, off, introFirst, onOpen, onPlayFirst, onPower }: Props) {
  const [menu, setMenu] = useState(false);
  const { boot, ceremony, guarded } = useTitleBoot(off);
  const attract = useAttract(boot >= 2);
  const touch = useMemo(() => coarsePointer(), []);
  const hasSave = Object.values(progress).some((p) => p.completed);
  const resume = nextContract(progress);
  const first = ATTACK_LEVELS[0];
  const firstLabel = `Contract 01 / ${CHIPS[first.id].name}`;

  useEffect(() => {
    startAmbient();
    return stopAmbient;
  }, []);

  const go = (hash: string) => {
    sfx.select();
    onOpen(hash);
  };
  const stages = `${off ? 'off' : 'lit'} ${boot >= 2 ? 'logo-on' : ''} ${boot >= 3 ? 'deck-on' : ''} ${boot >= TITLE_BOOT_DONE ? 'all-on' : ''}`;

  return (
    <div className={`title2 ${stages} ${ceremony ? 'ceremony' : ''}`}>
      <div className="bench-bg" aria-hidden="true">
        <span className="lamp" />
      </div>
      <div className="attract" aria-hidden="true">
        <div className="socket">
          <div className="pkg2 seated">
            <span className="pins top" />
            <span className="pins bot" />
            <p className="etch">
              <b>{VENDOR.mark}</b> <b>{CHIPS[first.id].code} {CHIPS[first.id].name}</b>
              <span>vault grade</span>
            </p>
            <div className="cavity">
              <DieCanvas controller={attract} bare backdrop />
            </div>
          </div>
        </div>
      </div>
      <div className="attract-fade" aria-hidden="true" />

      <main id="main" className="title2-main" tabIndex={-1}>
        <p className="dymo">
          {LAB.full} / {VENDOR.mark} chips under test
        </p>
        <h1 className="visually-hidden">Hammer Time</h1>
        <LogoCanvas on={boot >= 2} />
        <p className="pitch">Flip one bit you are never allowed to touch.</p>
        <p className="context">A puzzle game about a real hardware bug.</p>

        <div className="title-menu">
          {off && (
            <button type="button" className="power-key" data-autofocus onClick={onPower}>
              <span className="power-lamp" aria-hidden="true" />
              <span className="power-word">{touch ? 'Tap to power on' : 'Press any key'}</span>
              <small>Powers the bench and starts the sound</small>
            </button>
          )}
          {/* One button. While the power is off it keeps its place, unlit and out of reach. */}
          <div className="title-deck" inert={guarded} aria-hidden={off || undefined}>
            <span className="screw tl" aria-hidden="true" />
            <span className="screw tr" aria-hidden="true" />
            {hasSave ? (
              // A returning player carries on where they left off. The story never plays here.
              <button type="button" className="runbtn" onPointerEnter={() => sfx.hover()} onClick={() => go(resume ? resume.hash : '#/bench')}>
                Continue <small>{resume ? resume.label : 'all contracts closed'}</small>
              </button>
            ) : (
              // A new player's first press plays the story, once. After that it is the first contract.
              <button
                type="button"
                className="runbtn"
                onPointerEnter={() => sfx.hover()}
                onClick={() => {
                  if (!introFirst) return go(`#/attack/${first.id}`);
                  sfx.select();
                  onPlayFirst();
                }}
              >
                Play <small>{firstLabel}</small>
              </button>
            )}
          </div>
        </div>
      </main>

      {/* Everything else is behind the three-line button, in the same corner as on the map and the contracts. */}
      <div className="title-corner" aria-hidden={off || undefined}>
        <MenuButton onClick={() => setMenu(true)} inert={guarded} />
      </div>

      <footer className="title2-foot" aria-hidden={off || undefined}>
        <div className="title-parity">
          <span className="unit" aria-hidden="true">
            <Face mood="idle" talking={false} on={boot >= TITLE_BOOT_DONE} />
          </span>
          <p className="tape">
            &gt; {HANDLER}: {hasSave ? TITLE_LINES.back : TITLE_LINES.fresh}
          </p>
        </div>
        <span className="fine-print">{VENDOR.full} is fictional. The bug is not.</span>
      </footer>

      {menu && <GameMenu where="title" onClose={() => setMenu(false)} />}
    </div>
  );
}
