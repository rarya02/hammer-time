import { describe, expect, it } from 'vitest';
import { loadProgress, recordResult, saveProgress, starsFor, type StorageLike } from './progress';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('progress', () => {
  it('round trips through storage', () => {
    const s = memoryStorage();
    saveProgress({ a: { completed: true } }, s);
    expect(loadProgress(s)).toEqual({ a: { completed: true } });
  });

  it('survives blocked or missing storage', () => {
    expect(loadProgress(throwing)).toEqual({});
    expect(() => saveProgress({}, throwing)).not.toThrow();
    expect(loadProgress(null)).toEqual({});
  });

  it('ignores corrupt data', () => {
    const s = memoryStorage();
    s.setItem('hammer-time:progress:v1', '{not json');
    expect(loadProgress(s)).toEqual({});
    s.setItem('hammer-time:progress:v1', '[1,2]');
    expect(loadProgress(s)).toEqual({});
  });

  it('keeps the best result', () => {
    let p = recordResult({}, 'd', { completed: true, bestOverhead: 20, stars: 2 });
    p = recordResult(p, 'd', { completed: true, bestOverhead: 30, stars: 1 });
    expect(p.d).toMatchObject({ bestOverhead: 20, stars: 2, completed: true });
    p = recordResult(p, 'd', { completed: false, failedRuns: 3 });
    expect(p.d.completed).toBe(true);
  });

  it('awards stars relative to par', () => {
    expect(starsFor(10, 15)).toBe(3);
    expect(starsFor(25, 15)).toBe(2);
    expect(starsFor(60, 15)).toBe(1);
  });
});
