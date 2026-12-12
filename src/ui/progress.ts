/** Progress persistence. Every storage access is wrapped: storage may be missing or blocked. */

export interface LevelProgress {
  completed: boolean;
  /** Defender levels: best overhead with zero flips. */
  bestOverhead?: number;
  stars?: number;
  failedRuns?: number;
  conceded?: boolean;
}

export type Progress = Record<string, LevelProgress>;

const KEY = 'hammer-time:progress:v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadProgress(storage: StorageLike | null = defaultStorage()): Progress {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Progress) : {};
  } catch {
    return {};
  }
}

export function saveProgress(progress: Progress, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage full or blocked: progress just will not persist.
  }
}

export function starsFor(overheadPct: number, par: number): number {
  if (overheadPct <= par) return 3;
  if (overheadPct <= par * 2) return 2;
  return 1;
}

/** Merge a new result into progress, keeping the best values. */
export function recordResult(progress: Progress, id: string, update: LevelProgress): Progress {
  const prev = progress[id] ?? { completed: false };
  const next: LevelProgress = {
    ...prev,
    ...update,
    completed: prev.completed || update.completed,
  };
  if (prev.bestOverhead !== undefined && update.bestOverhead !== undefined) {
    next.bestOverhead = Math.min(prev.bestOverhead, update.bestOverhead);
  }
  if (prev.stars !== undefined && update.stars !== undefined) next.stars = Math.max(prev.stars, update.stars);
  return { ...progress, [id]: next };
}
