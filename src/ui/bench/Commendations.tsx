import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, achievementById } from '../../game/achievements';
import { prefersReducedMotion } from '../motion';

/** One commendation as a card on the bench. Earned ones carry a stamp and PARITY's note. */
export function CommendationCard({ id, earned }: { id: string; earned: boolean }) {
  const a = achievementById(id);
  if (!a) return null;
  return (
    <li className={`paper medal ${earned ? 'earned' : 'pending'}`}>
      <p className="medal-title">{a.title}</p>
      <p className="medal-req">{a.requirement}</p>
      {earned ? (
        <>
          <p className="pencil-note medal-note">
            {a.note} <span className="sig">P.</span>
          </p>
          <span className="medal-stamp" aria-hidden="true">
            Earned
          </span>
          <span className="visually-hidden">Earned.</span>
        </>
      ) : (
        <span className="visually-hidden">Not earned yet.</span>
      )}
    </li>
  );
}

/** Every commendation, earned or not, as a row of cards. */
export function CommendationBoard({ earned, only }: { earned: readonly string[]; only?: 'earned' }) {
  const list = only === 'earned' ? ACHIEVEMENTS.filter((a) => earned.includes(a.id)) : ACHIEVEMENTS;
  if (list.length === 0) return null;
  return (
    <ul className="medals">
      {list.map((a) => (
        <CommendationCard key={a.id} id={a.id} earned={earned.includes(a.id)} />
      ))}
    </ul>
  );
}

const TOAST_MS = 4600;

/**
 * A card that slides onto the bench when a commendation is earned, then
 * leaves by itself. One at a time; the rest wait their turn.
 */
export function CommendationToast({ queue, onDone }: { queue: readonly string[]; onDone: () => void }) {
  const id = queue[0];
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!id) return;
    setLeaving(false);
    const quick = prefersReducedMotion();
    const t1 = window.setTimeout(() => setLeaving(true), TOAST_MS - (quick ? 0 : 400));
    const t2 = window.setTimeout(onDone, TOAST_MS);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [id, onDone]);
  const a = id ? achievementById(id) : undefined;
  return (
    <div className="toast-dock" role="status" aria-live="polite">
      {a && (
        <button type="button" key={id} className={`paper toast ${leaving ? 'leaving' : ''}`} onClick={onDone}>
          <span className="toast-tag">Commendation</span>
          <span className="toast-title">{a.title}</span>
          <span className="toast-note">{a.note}</span>
          <span className="medal-stamp" aria-hidden="true">
            Earned
          </span>
        </button>
      )}
    </div>
  );
}
