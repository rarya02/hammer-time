import { useSyncExternalStore } from 'react';
import type { MotionSetting } from './settings';

/**
 * Motion. The system says whether the player wants less of it, and the
 * game's own setting can overrule the system either way. Screen shake has a
 * switch of its own, and never happens when motion is reduced.
 */

let setting: MotionSetting = 'system';
let shake = true;
const listeners = new Set<() => void>();

function systemReduced(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** True when motion should be reduced: the game's setting if it has one, the system's otherwise. */
export function prefersReducedMotion(): boolean {
  return setting === 'system' ? systemReduced() : setting === 'reduce';
}

/** True when the board may jolt. */
export function shakeAllowed(): boolean {
  return shake && !prefersReducedMotion();
}

/** Apply the game's motion settings. The stylesheet reads the attribute, the canvases ask this module. */
export function setMotion(next: MotionSetting, allowShake: boolean): void {
  setting = next;
  shake = allowShake;
  try {
    const root = document.documentElement;
    if (next === 'system') delete root.dataset.motion;
    else root.dataset.motion = next;
  } catch {
    // No document: nothing to mark.
  }
  for (const fn of listeners) fn();
}

/** Hear about a change of the setting or of the system preference. */
export function onMotionChange(fn: () => void): () => void {
  listeners.add(fn);
  let query: MediaQueryList | null = null;
  try {
    query = window.matchMedia('(prefers-reduced-motion: reduce)');
    query.addEventListener?.('change', fn);
  } catch {
    query = null;
  }
  return () => {
    listeners.delete(fn);
    try {
      query?.removeEventListener?.('change', fn);
    } catch {
      // ignore
    }
  };
}

/** The same answer as prefersReducedMotion, kept up to date while the component is on screen. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(onMotionChange, prefersReducedMotion, prefersReducedMotion);
}

/** True on touch first devices, where "click" and key hints read wrong. */
export function coarsePointer(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}
