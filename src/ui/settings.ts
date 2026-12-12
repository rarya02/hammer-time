/** Player settings. Stored apart from progress so clearing one never loses the other. */
import type { StorageLike } from './progress';

export interface Settings {
  muted: boolean;
  /**
   * Undefined until the player finishes, skips or replays the tutorial.
   * While undefined, having any cleared level counts as done, so players
   * with a save from before the tutorial existed are not sent back to it.
   */
  tutorialDone?: boolean;
  /** Mechanics the player has met. They are announced once and then filed in the Field Manual. */
  seen: string[];
  /** Open every chip on the bench, whatever has been cleared. */
  unlockAll: boolean;
}

export const DEFAULT_SETTINGS: Settings = { muted: false, seen: [], unlockAll: false };

const KEY = 'hammer-time:settings:v1';

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadSettings(storage: StorageLike | null = defaultStorage()): Settings {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, seen: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULT_SETTINGS, seen: [] };
    const p = parsed as Record<string, unknown>;
    return {
      muted: p.muted === true,
      ...(typeof p.tutorialDone === 'boolean' ? { tutorialDone: p.tutorialDone } : {}),
      seen: Array.isArray(p.seen) ? p.seen.filter((x): x is string => typeof x === 'string') : [],
      unlockAll: p.unlockAll === true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, seen: [] };
  }
}

export function saveSettings(settings: Settings, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked: the setting lasts for this visit only.
  }
}

/** True while the guided first contract should still be offered. */
export function tutorialPending(settings: Settings, hasClearedLevel: boolean): boolean {
  return !(settings.tutorialDone ?? hasClearedLevel);
}
