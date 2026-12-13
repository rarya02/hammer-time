import { useEffect, useRef, type ReactNode } from 'react';
import { LAYER_DIALOG, useEscape } from './escape';

interface Props {
  className?: string;
  /** Id of the heading that names the dialog. */
  labelledBy: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A modal dialog: it traps focus, dims what is behind it, and closes on
 * Escape or a click on the backdrop. Opened over another dialog, it is the
 * one Escape closes first.
 */
export function Modal({ className = '', labelledBy, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // What had the focus gets it back when the dialog goes, so the keyboard is never left nowhere.
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    }
    (el.querySelector<HTMLElement>('[data-modal-focus]') ?? el).focus({ preventScroll: true });
    return () => {
      // While it is modal, everything outside it is inert and cannot take the focus. So it closes first.
      if (el.open && typeof el.close === 'function') el.close();
      else el.removeAttribute('open');
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  useEscape(() => close.current(), true, LAYER_DIALOG);

  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={labelledBy}
      tabIndex={-1}
      // The browser's own ways of closing a dialog (the back gesture on a phone) end in the same place.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        // Closed by the browser, not by this component putting it away.
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === ref.current) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
