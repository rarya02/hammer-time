import { useEffect, useRef } from 'react';
import { INTRO_CHAPTERS } from '../../game/intro';
import { MECHANICS, mechanicSource } from '../../game/mechanics';
import { VENDOR } from '../../game/story';
import { useGame } from '../game';

/**
 * The Field Manual: the vendor's service manual, with the handler's notes.
 * A section appears once the player has met what it describes. Until then
 * it is a blacked out heading that says where it turns up.
 */
export function FieldManual() {
  const { settings } = useGame();
  const known = new Set(settings.seen);
  const count = MECHANICS.filter((m) => known.has(m.id)).length;
  return (
    <article className="paper manual">
      <div className="sheet-frame">
        <header className="sheet-head">
          <p className="sheet-vendor">{VENDOR.full}</p>
          <p className="manual-head">
            Field manual / disturbance errors{' '}
            <span className="struck">
              (theoretical)
              <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
                <path d="M1 8 Q30 1 60 6 T99 4" />
              </svg>
            </span>{' '}
            <span className="pencil-note">it is not.</span>
          </p>
        </header>
        <h2 className="manual-title" id="manual-title">
          Field Manual
        </h2>
        <p className="manual-count">
          {count} of {MECHANICS.length} sections filed. The rest turn up on the bench.
        </p>
        <p className="manual-intro">
          <span className="sec">4.0</span> New to all this?{' '}
          {INTRO_CHAPTERS.map((c) => (
            <span key={c.id}>
              <a href={`#/intro/${c.id}`} data-intro-link={c.id}>
                {c.menu}
              </a>{' '}
              {c.id === 'bug' ? 'The bug, in seven pictures. ' : 'Who you work for, and what the job is.'}
            </span>
          ))}
        </p>
        <ol className="manual-list">
          {MECHANICS.map((m, i) => {
            const src = mechanicSource(m);
            const where = `contract ${String(src.number).padStart(2, '0')}`;
            return known.has(m.id) ? (
              <li key={m.id}>
                <h3>
                  <span className="sec">4.{i + 1}</span> {m.title}
                </h3>
                <p className="manual-line">{m.line}</p>
                <p className="manual-more">{m.more}</p>
              </li>
            ) : (
              <li key={m.id} className="locked">
                <h3>
                  <span className="sec">4.{i + 1}</span> <span className="redacted" aria-hidden="true" />
                  <span className="visually-hidden">Not filed yet.</span>
                </h3>
                <p className="manual-more">
                  Turns up in {where}
                  {m.onWin ? ', once it is closed.' : '.'}
                </p>
              </li>
            );
          })}
        </ol>
        <h3 className="manual-keys-h">Keys</h3>
        <p className="manual-keys">
          <kbd>Tab</kbd> to a row, <kbd>Enter</kbd> adds it, <kbd>Up</kbd> and <kbd>Down</kbd> move between rows. <kbd>Space</kbd> runs or
          pauses. <kbd>S</kbd> steps one tick, <kbd>R</kbd> resets, <kbd>F</kbd> skips to the end. <kbd>Backspace</kbd> removes the last
          step. <kbd>H</kbd> asks for a hint, <kbd>M</kbd> opens this manual.
        </p>
      </div>
    </article>
  );
}

/** The manual in a dialog, so it can be read from any level without losing the run. */
export function ManualDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open', '');
  }, []);
  return (
    <dialog
      ref={ref}
      className="manual-dialog"
      aria-labelledby="manual-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <FieldManual />
      <div className="manual-close">
        <button type="button" className="key primary" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
