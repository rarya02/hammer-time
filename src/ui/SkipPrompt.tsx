import { Modal } from './Modal';

interface Props {
  /** What would be skipped, as it reads after "Skip": "the intro", "the tutorial". */
  what: string;
  onSkip: () => void;
  onStay: () => void;
}

/**
 * Escape during the intro or the tutorial does not skip at once: one stray
 * key should not throw away the only explanation a new player gets. It asks.
 * Enter skips, and Escape again stays. Space does nothing, because Space is
 * what the intro has the player hammering with. The Skip button on the page
 * is a deliberate press and still skips without asking.
 */
export function SkipPrompt({ what, onSkip, onStay }: Props) {
  return (
    <Modal className="skip-prompt" labelledBy="skip-title" onClose={onStay}>
      <div
        className="pause-panel"
        onKeyDown={(e) => {
          const onStay = e.target instanceof Element && e.target.closest('[data-skip-stay]') !== null;
          // Space is the key a player is hammering with when a stray Escape brings this up. It must not skip.
          if (e.key === ' ' && !onStay) return e.preventDefault();
          if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
          // Enter skips from anywhere in the prompt, except on Stay, where it does what that button says.
          if (onStay) return;
          e.preventDefault();
          onSkip();
        }}
        onKeyUp={(e) => {
          // A button answers Space when the key comes up, so that is stopped here as well.
          if (e.key === ' ' && !(e.target instanceof Element && e.target.closest('[data-skip-stay]'))) e.preventDefault();
        }}
      >
        <span className="screw tl" aria-hidden="true" />
        <span className="screw tr" aria-hidden="true" />
        <h2 id="skip-title" className="dymo">
          Skip?
        </h2>
        <p className="pause-where">Skip {what}? You can replay it from the menu.</p>
        <div className="skip-keys">
          <button type="button" className="keybtn" data-modal-focus onClick={onSkip}>
            Skip <kbd className="keycap">Enter</kbd>
          </button>
          <button type="button" className="keybtn" data-skip-stay onClick={onStay}>
            Stay <kbd className="keycap">Esc</kbd>
          </button>
        </div>
      </div>
    </Modal>
  );
}
