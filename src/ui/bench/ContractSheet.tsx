import { useEffect, useRef, type ReactNode } from 'react';
import type { StarBreakdown } from '../../game/stars';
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
  number: number;
  chip: ChipInfo;
  parTicks: number | null;
  best?: number;
}

/** The contract, lying at the top of the bench during play. */
export function ContractSlip({ number, chip, parTicks, best }: SlipProps) {
  return (
    <div className="paper slip">
      <p className="slip-title">
        <b>Contract {String(number).padStart(2, '0')}</b> {VENDOR.mark} {chip.code} {chip.name}, {chip.year}
      </p>
      <ManualHead chip={chip} />
      <p className="slip-goal">
        Flip the lock bit. Do not touch its row.
        {parTicks !== null && <> Par: {parTicks} ticks.</>}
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

interface ResultProps {
  kind: 'breached' | 'held';
  number: number;
  chip: ChipInfo;
  /** Ticks the run took. */
  ticks: number;
  budget: number;
  patternLength: number;
  breakdown: StarBreakdown | null;
  /** Why the vault held, in plain words. */
  reason?: string;
  /** What just happened, from the level. */
  debrief?: string;
  /** The handler's pencil note. */
  note: readonly string[];
  actions: ReactNode;
}

const STAMP_AT = 520;
const STAR_AT = 1000;
const STAR_GAP = 330;

/**
 * The contract sheet after a run: the result gets stamped on it, and on a
 * win the stars land one at a time. Sounds are timed to the animation.
 */
export function ResultSheet({ kind, number, chip, ticks, budget, patternLength, breakdown, reason, debrief, note, actions }: ResultProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stars = kind === 'breached' ? (breakdown?.stars ?? 1) : 0;

  useEffect(() => {
    const quick = prefersReducedMotion();
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, quick ? Math.min(ms, 60) : ms));
    at(STAMP_AT, () => {
      sfx.stamp();
      if (!quick) ref.current?.classList.add('thud');
    });
    if (kind === 'held') at(STAMP_AT + 260, () => sfx.fail());
    for (let i = 0; i < stars; i++) at(STAR_AT + i * STAR_GAP, () => sfx.star(i));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [kind, stars]);

  const win = kind === 'breached';
  const starRows = [
    { got: win, label: 'Lock bit flipped' },
    { got: win && !!breakdown?.inTime, label: breakdown?.par ? `In ${breakdown.par.ticks} ticks or fewer` : 'In par ticks' },
    { got: win && !!breakdown?.short, label: breakdown?.par ? `Pattern of ${breakdown.par.length} or shorter` : 'Short pattern' },
  ];

  return (
    <section ref={ref} className={`paper result-sheet ${kind}`} aria-label={win ? 'Contract closed' : 'Vault held'}>
      <div className="sheet-frame">
        <header className="sheet-head">
          <p className="sheet-vendor">{VENDOR.full}</p>
          <ManualHead chip={chip} />
        </header>

        <p className={`stamp ${win ? 'breached' : 'held'}`} style={{ animationDelay: `${STAMP_AT - 180}ms` }}>
          {win ? 'BREACHED' : 'HELD'}
          <small>
            Contract {String(number).padStart(2, '0')} / {chip.code} {chip.name}
          </small>
        </p>
        {/* The words screen readers and tests look for. */}
        <p className="visually-hidden" role="status">
          {win ? 'BREACHED' : 'TARGET HELD'}
        </p>

        <table className="sheet-table">
          <tbody>
            <tr>
              <th scope="row">Lock bit</th>
              <td>{win ? `flipped on tick ${ticks}` : `held for all ${budget} ticks`}</td>
            </tr>
            <tr>
              <th scope="row">Pattern</th>
              <td>
                {patternLength} {patternLength === 1 ? 'row' : 'rows'}, looped
              </td>
            </tr>
          </tbody>
        </table>

        {win && (
          <ol className="sheet-stars" aria-label={`${stars} of 3 stars`}>
            {starRows.map((s, i) => (
              <li key={i} className={s.got ? 'got' : 'missed'}>
                <span className="star" aria-hidden="true" style={s.got ? { animationDelay: `${STAR_AT + i * STAR_GAP - 120}ms` } : undefined}>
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
        {debrief && (
          <>
            <h3 className="sheet-h">What just happened</h3>
            <p className="sheet-body">{debrief}</p>
          </>
        )}

        <p className="pencil-note sheet-note">
          {note.join(' ')} <span className="sig">P.</span>
        </p>

        <div className="sheet-actions">{actions}</div>
      </div>
    </section>
  );
}
