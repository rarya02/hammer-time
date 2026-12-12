import { describe, expect, it } from 'vitest';
import type { StorageLike } from './progress';
import { loadSettings, saveSettings, tutorialPending } from './settings';

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('settings', () => {
  it('remembers the mute toggle', () => {
    const s = memoryStorage();
    expect(loadSettings(s).muted).toBe(false);
    saveSettings({ muted: true }, s);
    expect(loadSettings(s).muted).toBe(true);
  });

  it('survives blocked, missing or corrupt storage', () => {
    expect(loadSettings(throwing)).toEqual({ muted: false });
    expect(() => saveSettings({ muted: true }, throwing)).not.toThrow();
    expect(loadSettings(null)).toEqual({ muted: false });
    const s = memoryStorage();
    s.setItem('hammer-time:settings:v1', '{nope');
    expect(loadSettings(s)).toEqual({ muted: false });
    s.setItem('hammer-time:settings:v1', '{"muted":"yes","tutorialDone":7}');
    expect(loadSettings(s)).toEqual({ muted: false });
  });

  it('offers the tutorial to new players only, until it is finished or replayed', () => {
    expect(tutorialPending({ muted: false }, false)).toBe(true);
    // A save from before the tutorial existed counts as done.
    expect(tutorialPending({ muted: false }, true)).toBe(false);
    expect(tutorialPending({ muted: false, tutorialDone: true }, false)).toBe(false);
    // Replay from How to play.
    expect(tutorialPending({ muted: false, tutorialDone: false }, true)).toBe(true);
  });
});
