import { useEffect, useRef } from 'react';
import { LAYER_NOTE, escapeTakenAbove } from './escape';

export type ShortcutMap = Partial<Record<string, () => void>>;

/** Radios, checkboxes and sliders take arrows and Space, never letters, so letter shortcuts are safe on them. */
const NOT_TEXT = new Set(['radio', 'checkbox', 'range', 'button']);

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLInputElement) return !NOT_TEXT.has(el.type);
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/**
 * Global keyboard shortcuts. Keys are matched on lower case `event.key`
 * (' ' for Space). Space and Enter are left alone on focused buttons so they
 * still activate them natively, except buttons marked data-space-shortcut
 * (row and pattern buttons), where Space keeps meaning run or pause.
 */
export function useShortcuts(map: ShortcutMap, enabled = true): void {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      // A dialog (the Field Manual, How to play) owns the keyboard while it is open,
      // Escape above all: the browser closes it, and nothing behind it should react.
      if (escapeTakenAbove(LAYER_NOTE) || (e.target instanceof Element && e.target.closest('dialog'))) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      // Enter on a focused link or control is that control's own.
      if (key === 'Enter' && e.target instanceof Element && e.target.closest('a, button, input, select, textarea, summary')) return;
      // Space, Enter and the arrows belong to a focused radio, checkbox or slider.
      if (e.target instanceof HTMLInputElement && key.length !== 1) return;
      if (e.target instanceof HTMLInputElement && key === ' ') return;
      if (e.target instanceof HTMLButtonElement) {
        if (key === 'Enter') return;
        if (key === ' ' && !('spaceShortcut' in e.target.dataset)) return;
      }
      const fn = ref.current[key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
