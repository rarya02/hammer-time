import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { VENDOR, type ChipInfo } from '../../game/story';
import { prefersReducedMotion } from '../motion';
import { sfx } from '../sound';

/** The manual's running head. The vendor calls the bug theoretical. The handler has a pencil. */
export function ManualHead({ chip }: { chip: ChipInfo }) {
  return (
    <p className="manual-head">
      Service manual / {chip.code} {chip.name} / Section 4: disturbance errors{' '}
      <span className="struck">
        (theoretical)
        <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1 8 Q30 1 60 6 T99 4" />
        </svg>
      </span>{' '}
      <span className="pencil-note">it is not.</span>
    </p>
  );
}

interface SlipProps {
  /** "Contract 01", "Contract 08", "Sandbox". */
  title: string;
  chip: ChipInfo;
  /** One line: what to do, and par. */
  goal: ReactNode;
  /** Best stars so far. */
  best?: number;
}

/** The contract, lying at the top of the bench during play. */
export function ContractSlip({ title, chip, goal, best }: SlipProps) {
  return (
    <div className="paper slip">
      <p className="slip-title">
        <b>{title}</b> {VENDOR.mark} {chip.code} {chip.name}, {chip.year}
      </p>
      <ManualHead chip={chip} />
      <p className="slip-goal">
        {goal}
        {best !== undefined && best > 0 && (
          <span className="slip-stars" aria-label={`Best so far: ${best} of 3 stars`}>
            {' '}
            {'★'.repeat(best)}
            {'☆'.repeat(3 - best)}
          </span>
        )}
      </p>
    </div>
  );
}

export interface SheetStar {
  got: boolean;
  label: string;
}

interface ResultProps {
  /** Good news is stamped in red, bad news in black. */
  tone: 'good' | 'bad';
  /** The word on the stamp. */
  stamp: string;
  /** The same result in words, for screen readers. */
  status: string;
  /** Under the stamp: which contract. */
  label: string;
  chip: ChipInfo;
  facts: [string, string][];
  /** Three, in order. Omit when the result earns no stars. */
  stars?: SheetStar[];
  /** Why it went the way it did, in plain words. */
  reason?: string;
  /** The decisive moment: a plot, the defense's table as it stood. */
  evidence?: ReactNode;
  /** A warning about a win, such as a defense that is too small for its class. */
  caveat?: ReactNode;
  debrief?: string;
  /** The handler's pencil note. */
  note: readonly string[];
  actions: ReactNode;
  /** Milliseconds before the sheet arrives, while the moment on the chip plays out. */
  delay?: number;
}

const STAMP_AT = 520;
const STAR_AT = 1000;
const STAR_GAP = 330;

/**
 * The contract sheet after a run: the result gets stamped on it, and on a
 * win the stars land one at a time. Sounds are timed to the animation.
 */
export function ResultSheet({ tone, stamp, status, label, chip, facts, stars, reason, evidence, caveat, debrief, note, actions, delay = 0 }: ResultProps) {
  const ref = useRef<HTMLDivElement>(null);
  const won = stars ? stars.filter((s) => s.got).length : 0;

  useEffect(() => {
    const quick = prefersReducedMotion();
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, quick ? Math.min(ms, 60) : delay + ms));
    at(STAMP_AT, () => {
      sfx.stamp();
      if (!quick) ref.current?.classList.add('thud');
    });
    if (tone === 'bad') at(STAMP_AT + 260, () => sfx.fail());
    let landed = 0;
    stars?.forEach((s, i) => {
      if (s.got) at(STAR_AT + i * STAR_GAP, () => sfx.star(landed++));
    });
    // The sheet's first key takes focus once it has arrived, so Enter moves on.
    at(80, () => ref.current?.querySelector<HTMLElement>('.sheet-actions .key')?.focus({ preventScroll: true }));
    return () => timers.forEach((t) => window.clearTimeout(t));
    // The sheet is mounted once per result.
  }, []);

  const ms = (n: number): CSSProperties => ({ animationDelay: `${delay + n}ms` });

  return (
    <div className="sheet-layer" style={ms(0)}>
      <section ref={ref} className={`paper result-sheet ${tone}`} aria-label={status} style={ms(0)}>
        <div className="sheet-frame">
          <header className="sheet-head">
            <p className="sheet-vendor">{VENDOR.full}</p>
            <ManualHead chip={chip} />
          </header>

          <p className={`stamp ${tone}`} style={ms(STAMP_AT - 180)} aria-hidden="true">
            {stamp}
            <small>{label}</small>
          </p>
          <p className="visually-hidden" role="status">
            {status}
          </p>

          <table className="sheet-table">
            <tbody>
              {facts.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {stars && (
            <ol className="sheet-stars" aria-label={`${won} of 3 stars`}>
              {stars.map((s, i) => (
                <li key={i} className={s.got ? 'got' : 'missed'}>
                  <span className="star" aria-hidden="true" style={s.got ? ms(STAR_AT + i * STAR_GAP - 120) : undefined}>
                    {s.got ? '★' : '☆'}
                  </span>
                  <span className="star-label">
                    {s.label}
                    <span className="visually-hidden">{s.got ? ': earned' : ': not earned'}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}

          {reason && <p className="sheet-reason">{reason}</p>}
          {caveat}
          {evidence && <div className="sheet-evidence">{evidence}</div>}
          {debrief && (
            <>
              <h3 className="sheet-h">What just happened</h3>
              <p className="sheet-body">{debrief}</p>
            </>
          )}

          {note.length > 0 && (
            <p className="pencil-note sheet-note">
              {note.join(' ')} <span className="sig">P.</span>
            </p>
          )}

          <div className="sheet-actions">{actions}</div>
        </div>
      </section>
    </div>
  );
}
