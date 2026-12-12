import { useEffect, useState } from 'react';
import { HANDLER } from '../game/story';
import { prefersReducedMotion } from './motion';

interface Props {
  /** Lines shown before play. */
  lines: readonly string[];
  /** A reaction to the last run, shown after the briefing. */
  reaction?: readonly string[];
}

const MS_PER_CHAR = 22;
const PAUSE_CHARS = 10;
const HIDDEN = { visibility: 'hidden' } as const;

/**
 * The handler: short terminal messages on a CRT panel. Lines type out, and
 * Skip shows them all at once. Screen readers get the full text immediately
 * and never the half typed version.
 */
export function Handler({ lines, reaction = [] }: Props) {
  const all = [...lines, ...reaction];
  const key = all.join('\n');
  const preKey = lines.join('\n');
  const count = (ls: readonly string[]) => ls.reduce((n, l) => n + l.length + PAUSE_CHARS, 0);
  const total = count(all);
  // How many characters have been typed, counting a short pause after each line.
  const [typed, setTyped] = useState(() => (prefersReducedMotion() ? Infinity : 0));
  const [seen, setSeen] = useState({ key, preKey });

  // A reaction types on after the briefing, which stays put. A new briefing starts over.
  if (seen.key !== key) {
    setSeen({ key, preKey });
    if (!prefersReducedMotion()) setTyped(seen.preKey === preKey ? Math.min(typed, count(lines)) : 0);
  }

  const done = typed >= total;
  useEffect(() => {
    if (done) return;
    const id = window.setInterval(() => setTyped((n) => n + 1), MS_PER_CHAR);
    return () => window.clearInterval(id);
  }, [done, key]);

  // Every line is laid out from the start, with the part not yet typed kept
  // invisible, so the panel never grows and pushes things around as it types.
  let budget = typed;
  let current = 0;
  const rows = all.map((line, i) => {
    if (budget > 0) current = i;
    const n = Math.max(0, Math.min(line.length, budget));
    budget -= line.length + PAUSE_CHARS;
    return { shown: line.slice(0, n), rest: line.slice(n), react: i >= lines.length };
  });

  return (
    <section className="crt" aria-label={`Handler ${HANDLER}`}>
      <div className="crt-head">
        <span>
          Handler / {HANDLER}
        </span>
        {done ? (
          <span className="line-name">Secure line</span>
        ) : (
          <button type="button" className="crt-skip" onClick={() => setTyped(Infinity)}>
            Skip
          </button>
        )}
      </div>
      <div className="visually-hidden">
        {all.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
      <div className="crt-lines" aria-hidden="true">
        {rows.map((r, i) => (
          <p key={i} className={[r.react ? 'react' : '', i === current ? 'current' : ''].join(' ').trim() || undefined}>
            <span className="prompt" style={i > current ? HIDDEN : undefined}>
              &gt;
            </span>{' '}
            {r.shown}
            {i === current && <span className="cursor" />}
            {r.rest && <span style={HIDDEN}>{r.rest}</span>}
          </p>
        ))}
      </div>
    </section>
  );
}
