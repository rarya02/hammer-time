import { useEffect, useMemo, useRef, useState } from 'react';
import { HammerRace, chaptersFor, handlerLines, type IntroBeat, type IntroChapter, type IntroPart } from '../../game/intro';
import { BenchBackdrop } from '../bench/BenchFrame';
import { Intercom } from '../bench/Intercom';
import { LAYER_GUIDE, useEscape } from '../escape';
import { coarsePointer, useReducedMotion } from '../motion';
import { SkipPrompt } from '../SkipPrompt';
import { sfx } from '../sound';
import { SCENES, type Live, type Stage } from './scenes';

interface Props {
  /** Both chapters for a first viewing, or one of them for a replay. */
  part: IntroPart;
  /** True for a new player: the last beat leads into the first contract. A replay just ends. */
  handsOver: boolean;
  /** The Wall is settled, so the story has moved on since chapter 2. */
  actOneClosed: boolean;
  /** Finished or skipped. */
  onDone: () => void;
}

type Step = { kind: 'card'; chapter: IntroChapter } | { kind: 'beat'; chapter: IntroChapter; beat: IntroBeat; index: number };

/** Presses closer together than this are one press: a held key or a double tap must not skip a beat. */
const MIN_GAP_MS = 260;
/** How long a title card stays up by itself. */
const CARD_MS = 2600;
/** After the flip, presses do nothing for this long, so the last press of the hammering cannot skip what it caused. */
const FLIP_HOLD_MS = 1300;

type RaceStatus = 'ready' | 'hammering' | 'beaten' | 'flipped';

const clock = () => performance.now() / 1000;

function stepsFor(part: IntroPart): Step[] {
  return chaptersFor(part).flatMap((chapter): Step[] => [
    { kind: 'card', chapter },
    ...chapter.beats.map((beat, index): Step => ({ kind: 'beat', chapter, beat, index })),
  ]);
}

/**
 * The intro: two short chapters, each a title card and a handful of beats,
 * one picture and one thought at a time. A click, a tap, Enter or Space
 * moves on. Skip is always there, and Escape asks before it skips.
 */
export function Intro({ part, handsOver, actOneClosed, onDone }: Props) {
  const steps = useMemo(() => stepsFor(part), [part]);
  const chapters = useMemo(() => chaptersFor(part), [part]);
  const reduced = useReducedMotion();
  const touch = useMemo(() => coarsePointer(), []);
  const [at, setAt] = useState(0);
  const step = steps[at];
  const last = at === steps.length - 1;
  const interactive = step.kind === 'beat' && !!step.beat.interactive;

  // The race of the beat the player does. It starts when the beat does.
  const race = useRef<HammerRace | null>(null);
  const [status, setStatus] = useState<RaceStatus>('ready');
  const flippedAtMs = useRef(0);
  const raceFor = useRef(-1);
  if (interactive && raceFor.current !== at) {
    raceFor.current = at;
    race.current = new HammerRace(clock());
  } else if (!interactive && raceFor.current !== -1) {
    raceFor.current = -1;
    race.current = null;
  }
  useEffect(() => {
    if (interactive) setStatus('ready');
  }, [interactive, at]);

  const lastPress = useRef(0);
  const state = useRef({ at, last, interactive, onDone });
  state.current = { at, last, interactive, onDone };

  const move = (by: 1 | -1) => {
    const now = performance.now();
    if (now - lastPress.current < MIN_GAP_MS) return;
    lastPress.current = now;
    const { at: here, last: end, onDone: done } = state.current;
    if (by === 1 && end) {
      sfx.select();
      done();
      return;
    }
    let next = here + by;
    // Going back steps over a title card: it would only send the player forward again.
    if (by === -1 && next >= 0 && steps[next].kind === 'card') next--;
    if (next < 0 || next === here) return;
    sfx.click();
    setAt(next);
  };

  /** One press on the beat the player does: the row is opened once. */
  const hammer = () => {
    const r = race.current;
    if (!r) return;
    const beaten = r.beaten;
    const result = r.open(clock());
    if (result === 'over') return;
    sfx.hit(r.leaked);
    sfx.leak(0.7);
    if (result === 'flipped') {
      flippedAtMs.current = performance.now();
      sfx.flip();
      setStatus('flipped');
    } else {
      setStatus(r.beaten > beaten ? 'beaten' : 'hammering');
    }
  };

  /** A press on the page: Enter, Space, a click or a tap. */
  const press = () => {
    const r = race.current;
    if (state.current.interactive && r) {
      if (r.flippedAt === null) return hammer();
      if (performance.now() - flippedAtMs.current < FLIP_HOLD_MS) return;
    }
    move(1);
  };
  /** True while a press still belongs to the hammering: before the flip, and for a moment after it. */
  const racing = () => {
    const r = race.current;
    return state.current.interactive && !!r && (r.flippedAt === null || performance.now() - flippedAtMs.current < FLIP_HOLD_MS);
  };
  const spaceTaken = useRef(false);
  const handlers = useRef({ move, press, racing });
  handlers.current = { move, press, racing };

  // Escape asks whether to skip. Enter in the prompt skips, and Escape again stays.
  const [asking, setAsking] = useState(false);
  const askingRef = useRef(asking);
  askingRef.current = asking;
  useEscape(() => setAsking(true), !asking, LAYER_GUIDE);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      // While the prompt is up the keyboard is the prompt's, and the intro waits behind it.
      if (askingRef.current) return;
      const onControl = e.target instanceof Element && e.target.closest('button, a') !== null;
      // While the row is being hammered, Space hammers wherever the focus is. A player who clicked Next to get
      // here has the focus on that button, and Space there would walk past the beat they were just told to do.
      if (e.key === ' ' && onControl && handlers.current.racing()) {
        e.preventDefault();
        spaceTaken.current = true;
        handlers.current.press();
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && !onControl) {
        // On a focused button these already do what the button does.
        e.preventDefault();
        handlers.current.press();
      } else if (e.key === 'ArrowRight') handlers.current.move(1);
      else if (e.key === 'ArrowLeft') handlers.current.move(-1);
    };
    // A button answers Space when the key comes up, so a press that was taken for hammering is stopped there as well.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' || !spaceTaken.current) return;
      spaceTaken.current = false;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // A title card moves on by itself. Without motion it waits to be dismissed.
  useEffect(() => {
    if (step.kind !== 'card' || reduced || asking) return;
    const timer = window.setTimeout(() => setAt((a) => (a === at ? Math.min(steps.length - 1, a + 1) : a)), CARD_MS);
    return () => window.clearTimeout(timer);
  }, [at, step.kind, reduced, steps.length, asking]);

  // While the player hammers, the refresh keeps coming round whether or not anything is pressed.
  useEffect(() => {
    if (!interactive) return;
    const timer = window.setInterval(() => {
      const r = race.current;
      if (!r || askingRef.current) return;
      const beaten = r.beaten;
      if (r.advance(clock()) === 0) return;
      sfx.refresh();
      if (r.beaten > beaten) setStatus('beaten');
    }, 100);
    return () => window.clearInterval(timer);
  }, [interactive, at]);

  const title = part === 'job' ? 'The story so far' : 'What is Rowhammer?';
  const chapter = step.chapter;
  const handing = step.kind === 'beat' && step.beat.id === 'handler';
  const nextLabel = last ? (handsOver ? 'Start contract 01' : 'Done') : 'Next';
  const firstBeat = steps.findIndex((s) => s.kind === 'beat');
  const row = '02';
  const raceLine: Record<RaceStatus, string> = {
    ready: `Your turn. ${touch ? 'Tap' : 'Press Space'} fast to open row ${row}, and get the cell in brackets down to its red line before the next refresh.`,
    hammering: 'Faster. It has to reach the red line before the refresh.',
    beaten: 'The refresh got there first, and the cell is full again. Hammer faster.',
    flipped: 'Flipped. A 1 became a 0, and you never touched that cell.',
  };

  return (
    <div className="bench intro">
      <BenchBackdrop />
      <header className="bench-top intro-top">
        <span className="dymo">
          Chapter {chapter.number}: {chapter.title}
        </span>
        <span className="intro-count">
          {chapters.map((c) => {
            const mine = c.id === chapter.id;
            const before = chapters.indexOf(c) < chapters.indexOf(chapter);
            const lit = mine ? (step.kind === 'beat' ? step.index + 1 : 0) : before ? c.beats.length : 0;
            return (
              <span key={c.id} className={`pips ${mine ? 'now' : ''}`} aria-hidden="true">
                <b>{c.number}</b>
                {c.beats.map((b, i) => (
                  <i key={b.id} className={i < lit ? 'on' : undefined} />
                ))}
              </span>
            );
          })}
          <span className="intro-where">{step.kind === 'beat' ? `${step.index + 1} / ${chapter.beats.length}` : `Chapter ${chapter.number}`}</span>
        </span>
        <button type="button" className="dymo intro-skip" onClick={onDone} aria-keyshortcuts="Escape">
          Skip intro <kbd className="keycap">Esc</kbd>
        </button>
      </header>

      {/* A click or a tap anywhere on the page moves on. The buttons below say so for the keyboard. */}
      <main
        id="main"
        className={`intro-main ${handing ? 'with-handler' : ''} ${interactive && status !== 'flipped' ? 'hammering' : ''}`}
        tabIndex={-1}
        onPointerDown={(e) => {
          // On the beat the player does, a press is felt at once, not when the finger lifts.
          if (!interactive || race.current?.flippedAt !== null) return;
          if (!(e.target instanceof Element) || e.target.closest('button, a')) return;
          hammer();
        }}
        onClick={(e) => {
          if (!(e.target instanceof Element) || e.target.closest('button, a')) return;
          // The press itself already opened the row.
          if (interactive && (race.current?.flippedAt === null || performance.now() - flippedAtMs.current < FLIP_HOLD_MS)) return;
          move(1);
        }}
      >
        <h1 className="visually-hidden">{title}</h1>
        {step.kind === 'card' ? (
          <div className="intro-stage intro-card" key={chapter.id}>
            <span className="dymo red">Chapter {chapter.number}</span>
            <h2>{chapter.title}</h2>
            <p>{chapter.lead}</p>
          </div>
        ) : (
          <IntroCanvas beat={step.beat} race={race} touch={touch} />
        )}
        <div className="intro-words" role="status" aria-live="polite">
          {step.kind === 'card' ? (
            <p className="visually-hidden">
              Chapter {chapter.number}: {chapter.title}. {chapter.lead}
            </p>
          ) : (
            <>
              <p className="visually-hidden">
                Chapter {chapter.number}, part {step.index + 1} of {chapter.beats.length}. Picture: {step.beat.picture}
              </p>
              {handing ? (
                <Intercom lines={handlerLines(handsOver, actOneClosed)} mood="idle" />
              ) : (
                <p key={step.beat.id} className="intro-line">
                  {step.beat.text}
                </p>
              )}
              {interactive && (
                <p key={status} className={`intro-prompt ${status}`} data-race={status}>
                  {raceLine[status]}
                </p>
              )}
            </>
          )}
        </div>
        <div className="intro-actions">
          <button type="button" className="key" disabled={at <= firstBeat} onClick={() => move(-1)}>
            Back
          </button>
          <button type="button" className="key primary" data-intro-next onClick={() => move(1)}>
            {nextLabel} <kbd className="keycap">{interactive && status !== 'flipped' ? '→' : 'Enter'}</kbd>
          </button>
        </div>
      </main>
      {asking && (
        <SkipPrompt
          what={part === 'all' ? 'the intro' : 'this chapter'}
          onSkip={() => {
            setAsking(false);
            onDone();
          }}
          onStay={() => setAsking(false)}
        />
      )}
    </div>
  );
}

interface CanvasProps {
  beat: IntroBeat;
  race: { current: HammerRace | null };
  touch: boolean;
}

/** The picture for a beat. Decoration for assistive technology: the words beside it say what it shows. */
function IntroCanvas({ beat, race, touch }: CanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const scene = SCENES[beat.id];
    if (!canvas || !scene) return;
    const ctx = canvas.getContext('2d');
    const stage: Stage = { ctx: ctx as CanvasRenderingContext2D, w: 0, h: 0, clock: 0, reduced, touch };

    // The last picture fades out over the new one, so one beat runs into the next.
    let ghost: HTMLCanvasElement | null = null;
    const ghostFrom = performance.now();
    if (ctx && !reduced && canvas.width > 0 && canvas.dataset.painted === 'yes') {
      ghost = document.createElement('canvas');
      ghost.width = canvas.width;
      ghost.height = canvas.height;
      ghost.getContext('2d')?.drawImage(canvas, 0, 0);
    }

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
    const live = (): Live | undefined => (scene.interactive && race.current ? { race: race.current, now: performance.now() / 1000, touch } : undefined);
    const paint = (t: number) => {
      if (!ctx || stage.w === 0) return;
      stage.clock = performance.now();
      ctx.clearRect(0, 0, stage.w, stage.h);
      scene.draw(stage, t, live());
      canvas.dataset.painted = 'yes';
      if (ghost) {
        const left = 1 - (stage.clock - ghostFrom) / 260;
        if (left <= 0) ghost = null;
        else {
          ctx.save();
          ctx.globalAlpha = left;
          ctx.drawImage(ghost, 0, 0, stage.w, stage.h);
          ctx.restore();
        }
      }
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
      // The beat the player does has no single moment: it is drawn again as the race goes on, in steps.
      const steps = scene.interactive ? window.setInterval(() => paint(scene.still), 125) : 0;
      return () => {
        ro.disconnect();
        window.clearTimeout(sound);
        window.clearInterval(steps);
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
  }, [beat.id, race, reduced, touch]);

  return (
    <div className="intro-stage">
      <canvas ref={ref} aria-hidden="true" />
    </div>
  );
}
