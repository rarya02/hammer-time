import { useEffect, useRef } from 'react';

interface Props {
  onClose: () => void;
  /** Start the guided first contract. */
  onTutorial: () => void;
}

/** Cell classes for a 5 x 3 pictogram: t idle, a in the pattern, d drained, f flipped. */
function Pict({ rows }: { rows: [string, string, string] }) {
  return (
    <span className="pict" aria-hidden="true">
      {rows.flatMap((row, r) => row.split('').map((ch, c) => <i key={`${r}-${c}`} className={ch === 't' ? undefined : ch} />))}
    </span>
  );
}

/** Three pictures and three sentences. The tutorial is one button away. */
export function HowToPlay({ onClose, onTutorial }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    // A modal dialog traps focus and closes on Escape by itself.
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open', '');
  }, []);

  return (
    <dialog
      ref={ref}
      className="howto"
      aria-labelledby="howto-title"
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === ref.current) onClose();
      }}
    >
      <h2 id="howto-title">How to play</h2>
      <ol>
        <li>
          <Pict rows={['ttttt', 'aaaaa', 'ttttt']} />
          <p>
            <strong>Pick a row.</strong> It joins your pattern.
          </p>
        </li>
        <li>
          <Pict rows={['ddddd', 'aaaaa', 'ddddd']} />
          <p>
            <strong>Press Run.</strong> Each time a row is opened, the rows next to it leak.
          </p>
        </li>
        <li>
          <Pict rows={['ttttt', 'aaaaa', 'ddfdd']} />
          <p>
            <strong>Flip the lock bit</strong> before the next refresh fills it back up.
          </p>
        </li>
      </ol>
      <p className="keys key-hint">
        <kbd>Tab</kbd> to a row, <kbd>Enter</kbd> to pick it, <kbd>Space</kbd> to run.
      </p>
      <div className="row-actions">
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
        <button type="button" className="btn primary" onClick={onTutorial}>
          Play the tutorial
        </button>
      </div>
    </dialog>
  );
}
