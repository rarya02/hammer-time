import { useEffect, useMemo, useState } from 'react';
import { CHIPS, HANDLER, VENDOR } from '../game/story';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { Simulation } from '../sim';
import { DieCanvas } from './bench/DieCanvas';
import { Face } from './bench/Intercom';
import { LogoCanvas } from './bench/LogoCanvas';
import { GameController } from './controller';
import { HowToPlay } from './HowToPlay';
import { prefersReducedMotion } from './motion';
import type { Progress } from './progress';
import { sfx, startAmbient, stopAmbient } from './sound';

interface Props {
  progress: Progress;
  muted: boolean;
  /** True while the guided first contract is still on offer. */
  tutorialPending: boolean;
  onToggleSound: () => void;
  onOpen: (hash: string) => void;
  onReplayTutorial: () => void;
}

interface Resume {
  hash: string;
  label: string;
}

/** The next contract the player has not closed, or null when there is nothing saved or nothing left. */
export function nextContract(progress: Progress): Resume | null {
  const all = [
    ...ATTACK_LEVELS.map((l, i) => ({ id: l.id, hash: `#/attack/${l.id}`, n: `Contract ${String(i + 1).padStart(2, '0')}` })),
    ...DEFEND_LEVELS.map((l, i) => ({ id: l.id, hash: `#/defend/${l.id}`, n: `Design ${String(i + 1).padStart(2, '0')}` })),
  ];
  if (!all.some((l) => progress[l.id]?.completed)) return null;
  const next = all.find((l) => !progress[l.id]?.completed);
  return next ? { hash: next.hash, label: `${next.n} / ${CHIPS[next.id]?.name ?? ''}` } : null;
}

/**
 * Attract mode: the first contract attacking itself, over and over, on a
 * chip lying on the bench behind the logo. No sound, nothing to press.
 */
function useAttract(): GameController {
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
    if (prefersReducedMotion()) return;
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
      controller.pause();
    };
  }, [controller]);

  return controller;
}

export function TitleScreen({ progress, muted, tutorialPending, onToggleSound, onOpen, onReplayTutorial }: Props) {
  const [showHow, setShowHow] = useState(false);
  const attract = useAttract();
  const hasSave = Object.values(progress).some((p) => p.completed);
  const resume = nextContract(progress);
  const first = ATTACK_LEVELS[0];
  // A new player goes straight to the guided first contract. Everyone else picks from the bench.
  const playNew = tutorialPending && !hasSave;

  useEffect(() => {
    startAmbient();
    return stopAmbient;
  }, []);

  const go = (hash: string) => {
    sfx.click();
    onOpen(hash);
  };

  return (
    <div className="title2">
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
        <p className="dymo">Red team contract / {VENDOR.full}</p>
        <h1 className="visually-hidden">Hammer Time</h1>
        <LogoCanvas />
        <p className="pitch">Flip one bit you are never allowed to touch.</p>

        <nav className="title-deck" aria-label="Main menu">
          <span className="screw tl" aria-hidden="true" />
          <span className="screw tr" aria-hidden="true" />
          <button type="button" className="runbtn" onClick={() => go(playNew ? `#/attack/${first.id}` : '#/bench')}>
            Play <small>{playNew ? 'Contract 01' : 'the bench'}</small>
          </button>
          <button type="button" className="keybtn" disabled={!hasSave} onClick={() => go(resume ? resume.hash : '#/bench')}>
            Continue <small>{!hasSave ? 'no save yet' : resume ? resume.label : 'all contracts closed'}</small>
          </button>
          <button
            type="button"
            className="keybtn"
            onClick={() => {
              sfx.click();
              setShowHow(true);
            }}
          >
            How to play <small>30 seconds</small>
          </button>
          <button type="button" className="toggle" role="switch" aria-checked={!muted} onClick={onToggleSound}>
            <span className="engrave">Sound</span>
            <span className="toggle-track" aria-hidden="true">
              <i />
            </span>
            <span className="state">{muted ? 'off' : 'on'}</span>
          </button>
        </nav>
        <p className="menu-links">
          <a href="#/how-real">How real is this?</a>
          <a href="https://github.com/rarya02/hammer-time">Source</a>
        </p>
      </main>

      <footer className="title2-foot">
        <div className="title-parity">
          <span className="unit" aria-hidden="true">
            <Face mood="idle" talking={false} on />
          </span>
          <p className="tape">
            &gt; {HANDLER}: {hasSave ? 'Back again. The bench is how you left it.' : "You're late. The chip is already on the bench."}
          </p>
        </div>
        <span>{VENDOR.full} is fictional. The bug is not.</span>
      </footer>

      {showHow && (
        <HowToPlay
          onClose={() => setShowHow(false)}
          onTutorial={() => {
            setShowHow(false);
            onReplayTutorial();
          }}
        />
      )}
    </div>
  );
}
