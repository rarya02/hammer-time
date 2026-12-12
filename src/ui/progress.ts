/** Progress persistence. Every storage access is wrapped: storage may be missing or blocked. */

export interface LevelProgress {
  completed: boolean;
  /** Defender levels: best overhead with zero flips. */
  bestOverhead?: number;
  /** Attack levels: fewest ticks to flip the lock bit. */
  bestTicks?: number;
  /** Distinct patterns that have been run to the end, each as its smallest rotation. */
  tried?: string[];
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
  if (prev.tried || update.tried) next.tried = [...new Set([...(prev.tried ?? []), ...(update.tried ?? [])])];
  if (prev.bestTicks !== undefined && update.bestTicks !== undefined) {
    next.bestTicks = Math.min(prev.bestTicks, update.bestTicks);
  }
  if (prev.stars !== undefined && update.stars !== undefined) next.stars = Math.max(prev.stars, update.stars);
  return { ...progress, [id]: next };
}
