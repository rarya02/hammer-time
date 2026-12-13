import { useEffect, useRef } from 'react';

/**
 * Escape closes the top-most thing first. Everything that Escape can close
 * (a callout, the Field Manual, settings, the pause menu) puts a handler on
 * this stack while it is open, and one listener hands the key to the one on
 * top. What sits underneath never hears it.
 *
 * Layers decide what is on top: a dialog is over the page it was opened
 * from, and a later one is over an earlier one.
 */

/** The page itself: with nothing open, Escape opens the pause menu. */
export const LAYER_PAGE = 0;
/** Something on the page that Escape puts away: the tutorial, the intro. */
export const LAYER_GUIDE = 1;
/** A note laid over the page: a callout. */
export const LAYER_NOTE = 2;
/** A dialog. Dialogs stack in the order they were opened. */
export const LAYER_DIALOG = 3;

interface Entry {
  layer: number;
  order: number;
  run: () => void;
}

const stack: Entry[] = [];
let order = 0;
let listening = false;

function top(): Entry | undefined {
  let best: Entry | undefined;
  for (const e of stack) if (!best || e.layer > best.layer || (e.layer === best.layer && e.order > best.order)) best = e;
  return best;
}

function onKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const entry = top();
  if (!entry) return;
  // Handled here, so a native dialog does not also close itself and leave the app out of step.
  e.preventDefault();
  entry.run();
}

/** Put a handler on the stack. Returns the way to take it off again. */
export function pushEscape(layer: number, run: () => void): () => void {
  const entry: Entry = { layer, order: ++order, run };
  stack.push(entry);
  if (!listening && typeof window !== 'undefined') {
    window.addEventListener('keydown', onKey);
    listening = true;
  }
  return () => {
    const i = stack.indexOf(entry);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** True while something above the page would take Escape: a dialog, a callout. */
export function escapeTakenAbove(layer: number): boolean {
  const entry = top();
  return !!entry && entry.layer > layer;
}

/** While `active`, Escape runs `run`, unless something above this layer is open. */
export function useEscape(run: () => void, active: boolean, layer: number): void {
  const ref = useRef(run);
  ref.current = run;
  useEffect(() => {
    if (!active) return;
    return pushEscape(layer, () => ref.current());
  }, [active, layer]);
}
