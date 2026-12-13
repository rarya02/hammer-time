import { Modal } from './Modal';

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
  return (
    <Modal className="howto" labelledBy="howto-title" onClose={onClose}>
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
        <button type="button" className="btn" data-modal-focus onClick={onClose}>
          Close
        </button>
        <button type="button" className="btn primary" onClick={onTutorial}>
          Play the tutorial
        </button>
      </div>
    </Modal>
  );
}
