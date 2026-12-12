import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HANDLER } from '../../game/story';
import { prefersReducedMotion } from '../motion';
import { sfx } from '../sound';

export type Mood = 'idle' | 'tense' | 'win' | 'fail';

interface Props {
  /** Lines shown before play. */
  lines: readonly string[];
  /** A reaction to the last run, printed after the briefing. */
  reaction?: readonly string[];
  mood: Mood;
  /** False until the unit has powered on. */
  on?: boolean;
  /** Buttons on the unit: asking for a hint. */
  actions?: ReactNode;
}

const MS_PER_CHAR = 24;
const PAUSE_CHARS = 12;
const HIDDEN = { visibility: 'hidden' } as const;

/**
 * The handler's intercom: a face on a round tube and a paper tape printer.
 * PARITY is drawn in scope traces. One eye is a 1, the other a 0, and the
 * mouth is a waveform that moves when a line is printing.
 *
 * Screen readers get every line at once and never the half printed version.
 */
export function Intercom({ lines, reaction = [], mood, on = true, actions }: Props) {
  const all = [...lines, ...reaction];
  const key = all.join('\n');
  const preKey = lines.join('\n');
  const count = (ls: readonly string[]) => ls.reduce((n, l) => n + l.length + PAUSE_CHARS, 0);
  const total = count(all);
  const reduced = prefersReducedMotion();
  const [typed, setTyped] = useState(() => (reduced ? Infinity : 0));
  const [seen, setSeen] = useState({ key, preKey });

  // A reaction prints on after the briefing, which stays put. A new briefing starts over.
  if (seen.key !== key) {
    setSeen({ key, preKey });
    if (!reduced) setTyped(seen.preKey === preKey ? Math.min(typed, count(lines)) : 0);
  }

  const done = typed >= total;
  const printing = on && !done;
  useEffect(() => {
    if (!printing) return;
    let n = 0;
    const id = window.setInterval(() => {
      setTyped((t) => t + 1);
      if (++n % 3 === 0) sfx.key();
    }, MS_PER_CHAR);
    return () => window.clearInterval(id);
  }, [printing, key]);

  let budget = on ? typed : 0;
  let current = 0;
  const rows = all.map((line, i) => {
    if (budget > 0) current = i;
    const n = Math.max(0, Math.min(line.length, budget));
    budget -= line.length + PAUSE_CHARS;
    return { shown: line.slice(0, n), rest: line.slice(n), react: i >= lines.length };
  });
  // Only what has started printing is on the tape. Older lines scroll up and out.
  const printed = rows.slice(0, current + 1);

  return (
    <section className={`unit intercom ${on ? 'is-on' : ''}`} aria-label={`Handler ${HANDLER}`}>
      <span className="screw tl" aria-hidden="true" />
      <span className="screw tr" aria-hidden="true" />
      <Face mood={mood} talking={printing} on={on} />
      <div className="intercom-side">
        <span className="dymo" aria-hidden="true">
          {HANDLER}
        </span>
        <span className="grille" aria-hidden="true" />
        <span className="lamp-row" aria-hidden="true">
          <i className={`led ${printing ? 'red' : ''}`} /> Live
        </span>
        {!done && (
          <button type="button" className="tape-skip" onClick={() => setTyped(Infinity)}>
            Skip
          </button>
        )}
        {actions}
      </div>
      <div className="visually-hidden">
        {all.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
      <div className="tape-slot" aria-hidden="true" />
      <div className="tape" aria-hidden="true">
        {printed.map((r, i) => (
          <p key={i} className={[r.react ? 'react' : '', i === current ? 'current' : 'old'].join(' ').trim()}>
            &gt; {r.shown}
            {i === current && !done && <span className="tape-cursor" />}
            {r.rest && <span style={HIDDEN}>{r.rest}</span>}
          </p>
        ))}
      </div>
    </section>
  );
}

/** PARITY's face. Idles, blinks, glances, and talks while the tape prints. */
export function Face({ mood, talking, on }: { mood: Mood; talking: boolean; on: boolean }) {
  const mouth = useRef<SVGPathElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const state = useRef({ mood, talking });
  state.current = { mood, talking };

  useEffect(() => {
    const reduced = prefersReducedMotion();
    let raf = 0;
    let nextBlink = performance.now() + 1800;
    let blinkUntil = 0;
    let glance = 0;
    let glanceUntil = 0;
    let nextGlance = performance.now() + 4000;

    const shape = (now: number) => {
      const { mood: m, talking: talk } = state.current;
      if (m === 'win' && !talk) return 'M36 84 Q64 106 92 84';
      if (m === 'fail' && !talk) return 'M38 92 Q64 82 90 92';
      // A waveform between two fixed ends. Louder when talking, tight and fast when tense.
      const amp = reduced ? (talk ? 4 : 0) : talk ? 5 + 6 * Math.abs(Math.sin(now * 0.013)) : m === 'tense' ? 2.6 : 1.3;
      const freq = talk ? 0.03 : m === 'tense' ? 0.02 : 0.003;
      let d = 'M34 88';
      for (let i = 1; i < 9; i++) {
        const env = Math.sin((i / 9) * Math.PI);
        const y = 88 + amp * env * Math.sin(now * freq + i * 1.9) * (i % 2 ? 1 : -1);
        d += ` L${34 + i * 6.7} ${y.toFixed(1)}`;
      }
      return `${d} L94 88`;
    };

    const tick = (now: number) => {
      mouth.current?.setAttribute('d', shape(now));
      if (!reduced && eyes.current) {
        if (now > nextBlink) {
          blinkUntil = now + 130;
          nextBlink = now + 2200 + Math.random() * 3600;
        }
        if (now > nextGlance) {
          glance = (Math.random() < 0.5 ? -1 : 1) * 4;
          glanceUntil = now + 900;
          nextGlance = now + 5000 + Math.random() * 6000;
        }
        const sy = now < blinkUntil ? 0.12 : state.current.mood === 'tense' ? 0.7 : 1;
        const dx = now < glanceUntil ? glance : 0;
        eyes.current.setAttribute('transform', `translate(${dx} ${53 * (1 - sy)}) scale(1 ${sy})`);
      }
      raf = requestAnimationFrame(tick);
    };
    if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className={`tube face-tube ${on ? '' : 'off'}`} aria-hidden="true">
      <svg viewBox="0 0 128 128">
        <defs>
          <filter id="parity-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="1.7" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g className="face-lines" fill="none" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" filter="url(#parity-glow)">
          <g ref={eyes}>
            <path d="M44 42 v22" />
            <ellipse cx="84" cy="53" rx="9" ry="11" />
          </g>
          <path ref={mouth} d="M34 88 H94" />
        </g>
      </svg>
    </div>
  );
}
