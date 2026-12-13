import { useEffect, useMemo, useRef, useState } from 'react';
import { INTRO_BEATS, INTRO_HANDLER } from '../../game/intro';
import { BenchBackdrop } from '../bench/BenchFrame';
import { Intercom } from '../bench/Intercom';
import { prefersReducedMotion } from '../motion';
import { sfx } from '../sound';
import { SCENES, type Stage } from './scenes';

interface Props {
  /** True for a new player: the last beat leads into the first contract. A replay just ends. */
  handsOver: boolean;
  /** Finished or skipped. */
  onDone: () => void;
}

/** Presses closer together than this are one press: a held key or a double tap must not skip a beat. */
const MIN_GAP_MS = 260;

/**
 * "What is Rowhammer?": five pictures and five sentences, before the
 * tutorial. A click, a tap, Enter or Space moves on. Skip is always there.
 */
export function Intro({ handsOver, onDone }: Props) {
  const [beat, setBeat] = useState(0);
  const last = beat === INTRO_BEATS.length - 1;
  const lastPress = useRef(0);
  const state = useRef({ beat, last, onDone });
  state.current = { beat, last, onDone };

  const move = (by: 1 | -1) => {
    const now = performance.now();
    if (now - lastPress.current < MIN_GAP_MS) return;
    lastPress.current = now;
    const { beat: b, last: end, onDone: done } = state.current;
    if (by === 1 && end) {
      sfx.select();
      done();
      return;
    }
    const next = Math.max(0, b + by);
    if (next === b) return;
    sfx.click();
    setBeat(next);
  };
  const moveRef = useRef(move);
  moveRef.current = move;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const onControl = e.target instanceof Element && e.target.closest('button, a') !== null;
      if (e.key === 'Escape') {
        e.preventDefault();
        state.current.onDone();
      } else if ((e.key === 'Enter' || e.key === ' ') && !onControl) {
        // On a focused button these already do what the button does.
        e.preventDefault();
        moveRef.current(1);
      } else if (e.key === 'ArrowRight') moveRef.current(1);
      else if (e.key === 'ArrowLeft') moveRef.current(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const b = INTRO_BEATS[beat];
  const nextLabel = last ? (handsOver ? 'Start contract 01' : 'Done') : 'Next';

  return (
    <div className="bench intro">
      <BenchBackdrop />
      <header className="bench-top intro-top">
        <span className="dymo">What is Rowhammer?</span>
        <span className="intro-count">
          <span className="pips" aria-hidden="true">
            {INTRO_BEATS.map((x, i) => (
              <i key={x.id} className={i <= beat ? 'on' : undefined} />
            ))}
          </span>
          <span>
            {beat + 1} / {INTRO_BEATS.length}
          </span>
        </span>
        <button type="button" className="dymo intro-skip" onClick={onDone} aria-keyshortcuts="Escape">
          Skip intro <kbd className="keycap">Esc</kbd>
        </button>
      </header>

      {/* A click or a tap anywhere on the page moves on. The buttons below say so for the keyboard. */}
      <main
        id="main"
        className={`intro-main ${last ? 'with-handler' : ''}`}
        tabIndex={-1}
        onClick={(e) => {
          if (!(e.target instanceof Element) || e.target.closest('button, a')) return;
          move(1);
        }}
      >
        <h1 className="visually-hidden">What is Rowhammer?</h1>
        <IntroCanvas beat={beat} />
        <div className="intro-words" role="status" aria-live="polite">
          <p className="visually-hidden">
            Part {beat + 1} of {INTRO_BEATS.length}. Picture: {b.picture}
          </p>
          {last ? (
            <Intercom lines={INTRO_HANDLER} mood="idle" />
          ) : (
            <p key={b.id} className="intro-line">
              {b.text}
            </p>
          )}
        </div>
        <div className="intro-actions">
          <button type="button" className="key" disabled={beat === 0} onClick={() => move(-1)}>
            Back
          </button>
          <button type="button" className="key primary" data-intro-next onClick={() => move(1)}>
            {nextLabel} <kbd className="keycap">Enter</kbd>
          </button>
        </div>
      </main>
    </div>
  );
}

/** The picture for a beat. Decoration for assistive technology: the words beside it say what it shows. */
function IntroCanvas({ beat }: { beat: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useMemo(() => prefersReducedMotion(), []);

  useEffect(() => {
    const canvas = ref.current;
    const scene = SCENES[beat];
    if (!canvas || !scene) return;
    const ctx = canvas.getContext('2d');
    const stage: Stage = { ctx: ctx as CanvasRenderingContext2D, w: 0, h: 0, clock: 0, reduced };
    const size = () => {
      if (!ctx) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stage.w = w;
      stage.h = h;
    };
    const paint = (t: number) => {
      if (!ctx || stage.w === 0) return;
      stage.clock = performance.now();
      ctx.clearRect(0, 0, stage.w, stage.h);
      scene.draw(stage, t);
    };
    size();

    if (reduced) {
      // A still: the moment that says it, drawn again whenever the size or the fonts change.
      const still = () => {
        size();
        paint(scene.still);
      };
      still();
      const ro = new ResizeObserver(still);
      ro.observe(canvas);
      void document.fonts?.ready.then(still);
      const sound = window.setTimeout(() => scene.cues.filter((c) => c.still).forEach((c) => c.play()), 120);
      return () => {
        ro.disconnect();
        window.clearTimeout(sound);
      };
    }

    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    let raf = 0;
    let started = -1;
    let lastFrame = 0;
    let lastT = -1;
    let round = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (started < 0) started = now;
      // A tab that was away comes back where it left off, without a burst of late sounds.
      if (lastFrame && now - lastFrame > 500) started += now - lastFrame;
      lastFrame = now;
      let t = (now - started) / 1000;
      if (Number.isFinite(scene.loop) && t >= scene.loop) {
        started += scene.loop * 1000;
        t -= scene.loop;
        round++;
        lastT = -1;
      }
      if (round < scene.soundLoops) for (const cue of scene.cues) if (cue.at > lastT && cue.at <= t) cue.play();
      lastT = t;
      paint(t);
    };
    if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [beat, reduced]);

  return (
    <div className="intro-stage" key={beat}>
      <canvas ref={ref} aria-hidden="true" />
    </div>
  );
}
