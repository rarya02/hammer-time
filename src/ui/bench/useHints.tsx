import { useState, type ReactNode } from 'react';
import { NUDGES } from '../../game/story';

/** Failed runs before the third hint, the one that loads a working answer, is offered. */
export const SHOW_ME_AFTER = 3;

interface Hints {
  /** Hint lines for the handler's tape, in the order they were asked for. */
  lines: string[];
  /** Any hint asked for on this visit, including Show me. */
  used: boolean;
  /** The buttons that ask for them. */
  buttons: ReactNode;
  /** Ask for the next hint, as the H key does. */
  next: () => void;
}

/**
 * Three hints, each asked for: a nudge, then the level's plain hint, then
 * "Show me", which loads an answer and is only offered after three failed runs.
 */
export function useHints(levelId: string, strong: string, failedRuns: number, onShowMe: (() => void) | null): Hints {
  const [tier, setTier] = useState(0);
  const [shown, setShown] = useState(false);
  const nudge = NUDGES[levelId];
  const lines: string[] = [];
  if (tier >= 1 && nudge) lines.push(`Hint. ${nudge}`);
  if (tier >= 2) lines.push(`Plainer. ${strong}`);
  const next = () => setTier((t) => Math.min(2, t + 1));
  const canShow = onShowMe !== null && failedRuns >= SHOW_ME_AFTER;
  return {
    lines,
    next,
    used: tier > 0 || shown,
    buttons: (
      <span className="hint-keys">
        {tier < 2 && (
          <button type="button" className="hint-key" onClick={next} aria-keyshortcuts="H">
            {tier === 0 ? 'Hint' : 'Plainer hint'}
          </button>
        )}
        {canShow && (
          <button
            type="button"
            className="hint-key show-me"
            onClick={() => {
              setShown(true);
              onShowMe?.();
            }}
          >
            Show me
          </button>
        )}
      </span>
    ),
  };
}
