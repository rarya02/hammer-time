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
  /** Effects volume, 0 to 1, on top of the master volume: everything that is not music. */
  effects: number;
  /** Motion: follow the system setting, or override it either way. */
  motion: MotionSetting;
  /** The board jolting when a chip lands or a bit flips. */
  shake: boolean;
  /** Ticks per second a run starts at. One of RUN_SPEEDS. */
  speed: number;
  /** Ids of commendations earned. */
  achievements: string[];
  /** Per sound levels from the mixer, on top of the mix in sound.ts. */
  mix: Record<string, number>;
}

export type MotionSetting = 'system' | 'reduce' | 'full';
export const MOTION_SETTINGS: readonly MotionSetting[] = ['system', 'reduce', 'full'];

/** The speeds on the deck's dial, in ticks per second. */
export const RUN_SPEEDS = [1, 2, 4, 8, 12, 20, 32, 60, 120, 240] as const;

export const DEFAULT_SETTINGS: Settings = {
  muted: false,
  seen: [],
  unlockAll: false,
  volume: 0.8,
  hum: true,
  music: 0.7,
  effects: 1,
  motion: 'system',
  shake: true,
  speed: 12,
  achievements: [],
  mix: {},
};

const level = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback);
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
      volume: level(p.volume, DEFAULT_SETTINGS.volume),
      hum: p.hum !== false,
      music: level(p.music, DEFAULT_SETTINGS.music),
      effects: level(p.effects, DEFAULT_SETTINGS.effects),
      motion: MOTION_SETTINGS.includes(p.motion as MotionSetting) ? (p.motion as MotionSetting) : 'system',
      shake: p.shake !== false,
      speed: (RUN_SPEEDS as readonly number[]).includes(p.speed as number) ? (p.speed as number) : DEFAULT_SETTINGS.speed,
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
 * A save wiped back to a first visit: nothing learned, nothing earned, the
 * intro and the tutorial on offer again. How the game sounds and looks is kept.
 */
export function withoutProgress(settings: Settings): Settings {
  const { tutorialDone: _tutorial, introSeen: _intro, ...kept } = settings;
  return { ...kept, seen: [], achievements: [], unlockAll: false };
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
