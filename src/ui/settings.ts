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
  /** True once the "What is Rowhammer?" intro has been finished or skipped. It plays by itself only once. */
  introSeen?: boolean;
  /** Mechanics the player has met. They are announced once and then filed in the Field Manual. */
  seen: string[];
  /** Open every chip on the bench, whatever has been cleared. */
  unlockAll: boolean;
  /** Master volume, 0 to 1. */
  volume: number;
  /** The bench hum, separately from the effects. */
  hum: boolean;
  /** Music volume, 0 to 1, on top of the master volume. */
  music: number;
  /** Ids of commendations earned. */
  achievements: string[];
  /** Per sound levels from the mixer, on top of the mix in sound.ts. */
  mix: Record<string, number>;
}

export const DEFAULT_SETTINGS: Settings = { muted: false, seen: [], unlockAll: false, volume: 0.8, hum: true, music: 0.7, achievements: [], mix: {} };

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const fresh = (): Settings => ({ ...DEFAULT_SETTINGS, seen: [], achievements: [], mix: {} });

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
    if (!raw) return fresh();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fresh();
    const p = parsed as Record<string, unknown>;
    const mix: Record<string, number> = {};
    if (p.mix && typeof p.mix === 'object' && !Array.isArray(p.mix)) {
      for (const [k, v] of Object.entries(p.mix)) if (typeof v === 'number' && Number.isFinite(v)) mix[k] = Math.max(0, Math.min(2, v));
    }
    return {
      muted: p.muted === true,
      ...(typeof p.tutorialDone === 'boolean' ? { tutorialDone: p.tutorialDone } : {}),
      ...(p.introSeen === true ? { introSeen: true } : {}),
      seen: strings(p.seen),
      unlockAll: p.unlockAll === true,
      volume: typeof p.volume === 'number' && Number.isFinite(p.volume) ? Math.max(0, Math.min(1, p.volume)) : DEFAULT_SETTINGS.volume,
      hum: p.hum !== false,
      music: typeof p.music === 'number' && Number.isFinite(p.music) ? Math.max(0, Math.min(1, p.music)) : DEFAULT_SETTINGS.music,
      achievements: strings(p.achievements),
      mix,
    };
  } catch {
    return fresh();
  }
}

export function saveSettings(settings: Settings, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked: the setting lasts for this visit only.
  }
}

/**
 * True while Play should open the intro first: a new player, on the way to
 * the tutorial, who has not seen it. Anyone with a save never gets it unasked.
 */
export function introPending(settings: Settings, hasClearedLevel: boolean): boolean {
  return !settings.introSeen && !hasClearedLevel && tutorialPending(settings, hasClearedLevel);
}

/** True while the guided first contract should still be offered. */
export function tutorialPending(settings: Settings, hasClearedLevel: boolean): boolean {
  return !(settings.tutorialDone ?? hasClearedLevel);
}
