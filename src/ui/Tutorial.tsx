import { useEffect, useState } from 'react';
import { TUTORIAL_ROW, TUTORIAL_STEPS } from '../game/story';
import type { GameController } from './controller';
import { prefersReducedMotion } from './motion';
import { playBlip } from './sound';
import { STEP_FLIP, STEP_LOCK, STEP_MEMORY, STEP_ROW, STEP_RUN, STEP_WATCH, tutorialStep } from './tutorialSteps';

export interface TutorialState {
  step: number;
  /** Dismiss one of the two read-only steps. */
  next: () => void;
}

/** Tracks the tutorial step from what the player has done on the first contract. */
export function useTutorial(c: GameController, active: boolean): TutorialState {
  const [read, setRead] = useState(0);
  const target = c.target;
  const step = tutorialStep(read, {
    rowInPattern: c.pattern.includes(TUTORIAL_ROW),
    started: c.running || c.sim.currentTick > 0,
    flipped: !!target && c.sim.isFlipped(target.row, target.col),
  });

  // Each step hands keyboard focus to the control it is about and brings it into view.
  useEffect(() => {
    if (!active) return;
    const id = window.setTimeout(() => {
      const el = focusTarget(step);
      el?.focus({ preventScroll: true });
      const narrow = window.matchMedia?.('(max-width: 960px)').matches ?? false;
      subjectElement(step)?.scrollIntoView?.({
        block: narrow ? 'center' : 'nearest',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
      if (step > STEP_MEMORY) playBlip(520 + step * 60);
    }, 0);
    return () => window.clearTimeout(id);
  }, [active, step]);

  return { step, next: () => setRead((r) => r + 1) };
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector);

function focusTarget(step: number): HTMLElement | null {
  if (step === STEP_ROW) return q(`button[data-row="${TUTORIAL_ROW}"]`);
  if (step === STEP_RUN) return q('[data-tut="run"]');
  if (step === STEP_WATCH) return null;
  return q('[data-tut="coach-action"]');
}

/** The element to keep on screen for a step. */
function subjectElement(step: number): HTMLElement | null {
  if (step === STEP_RUN) return q('[data-tut="run"]');
  if (step === STEP_ROW) return q(`[data-row-label="${TUTORIAL_ROW}"]`);
  return q('[data-tut="pkg"]');
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

function pad(r: { top: number; left: number; right: number; bottom: number }, by: number): Box {
  return { top: r.top - by, left: r.left - by, width: r.right - r.left + by * 2, height: r.bottom - r.top + by * 2 };
}

/** Where the spotlight goes for a step, in viewport coordinates. Null when it cannot be measured. */
function subjectBox(step: number, c: GameController): Box | null {
  const canvas = q('[data-tut="canvas"]')?.getBoundingClientRect();
  const { rows, cols } = c.sim.config;
  const target = c.target;
  switch (step) {
    case STEP_MEMORY: {
      const die = q('[data-tut="die"]')?.getBoundingClientRect();
      return die ? pad(die, 4) : null;
    }
    case STEP_LOCK:
    case STEP_FLIP: {
      if (!canvas || !target) return null;
      const w = canvas.width / cols;
      const h = canvas.height / rows;
      const left = canvas.left + target.col * w;
      const top = canvas.top + target.row * h;
      return pad({ top, left, right: left + w, bottom: top + h }, 12);
    }
    case STEP_ROW: {
      const label = q(`[data-row-label="${TUTORIAL_ROW}"]`)?.getBoundingClientRect();
      if (!label || !canvas) return null;
      return pad({ top: label.top, left: label.left, right: canvas.right, bottom: label.bottom }, 5);
    }
    case STEP_RUN: {
      const run = q('[data-tut="run"]')?.getBoundingClientRect();
      return run ? pad(run, 7) : null;
    }
    case STEP_WATCH: {
      const pkg = q('[data-tut="pkg"]')?.getBoundingClientRect();
      return pkg ? pad(pkg, 2) : null;
    }
    default:
      return null;
  }
}

/** The lit cutout. Follows its subject every frame, so resizing and scrolling just work. */
export function Spotlight({ step, controller }: { step: number; controller: GameController }) {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return;
    let raf = 0;
    const measure = () => {
      const b = subjectBox(step, controller);
      setBox((prev) => {
        if (!b || b.width <= 0) return null;
        const same =
          prev &&
          Math.abs(prev.top - b.top) < 0.5 &&
          Math.abs(prev.left - b.left) < 0.5 &&
          Math.abs(prev.width - b.width) < 0.5 &&
          Math.abs(prev.height - b.height) < 0.5;
        return same ? prev : b;
      });
      raf = requestAnimationFrame(measure);
    };
    raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [step, controller]);

  if (!box) return null;
  return <div className="tut-spot" aria-hidden="true" style={box} />;
}

interface CoachProps {
  step: number;
  controller: GameController;
  onNext: () => void;
  onFinish: () => void;
  onSkip: () => void;
}

/** One instruction at a time. A side note on desktop, a bottom sheet on a phone. */
export function Coach({ step, controller, onNext, onFinish, onSkip }: CoachProps) {
  const text = TUTORIAL_STEPS[step];
  const target = controller.target;
  const flipped = !!target && controller.sim.isFlipped(target.row, target.col);
  const chargeText = flipped ? 'flipped' : `${Math.round(controller.lockFraction() * 100)}%`;
  const rowName = String(TUTORIAL_ROW).padStart(2, '0');

  return (
    <aside className="coach" aria-label="Tutorial">
      <p className="coach-step">
        <span>
          STEP {step + 1} / {TUTORIAL_STEPS.length}
        </span>
        <span className="pips" aria-hidden="true">
          {TUTORIAL_STEPS.map((_, i) => (
            <i key={i} className={i <= step ? 'on' : undefined} />
          ))}
        </span>
      </p>
      <div role="status" aria-live="polite">
        <h3>{text.title}</h3>
        <p>{text.body}</p>
      </div>
      <div className="coach-actions">
        {text.action === 'finish' ? (
          <span />
        ) : (
          <button type="button" className="link-btn" onClick={onSkip}>
            Skip tutorial
          </button>
        )}
        {text.action === 'next' && (
          <button type="button" className="btn primary" data-tut="coach-action" onClick={onNext}>
            Next <kbd className="keycap">Enter</kbd>
          </button>
        )}
        {text.action === 'finish' && (
          <button type="button" className="btn primary" data-tut="coach-action" onClick={onFinish}>
            Finish <kbd className="keycap">Enter</kbd>
          </button>
        )}
        {text.action === 'add-row' && (
          <span className="coach-wait">
            Row {rowName} is lit <kbd className="keycap">Enter</kbd>
          </span>
        )}
        {text.action === 'run' && (
          <span className="coach-wait">
            Run is lit <kbd className="keycap">Space</kbd>
          </span>
        )}
        {text.action === 'watch' && (
          <span className="coach-wait live" aria-hidden="true">
            Lock charge {chargeText}
          </span>
        )}
      </div>
    </aside>
  );
}
