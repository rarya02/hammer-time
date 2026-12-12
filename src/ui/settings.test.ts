import { describe, expect, it } from 'vitest';
import type { StorageLike } from './progress';
import { loadSettings, saveSettings, tutorialPending } from './settings';

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const BASE = { muted: false, seen: [], unlockAll: false, volume: 0.8, hum: true, achievements: [], mix: {} };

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
    saveSettings({ ...BASE, muted: true }, s);
    expect(loadSettings(s).muted).toBe(true);
  });

  it('survives blocked, missing or corrupt storage', () => {
    expect(loadSettings(throwing)).toEqual(BASE);
    expect(() => saveSettings({ ...BASE, muted: true }, throwing)).not.toThrow();
    expect(loadSettings(null)).toEqual(BASE);
    const s = memoryStorage();
    s.setItem('hammer-time:settings:v1', '{nope');
    expect(loadSettings(s)).toEqual(BASE);
    s.setItem('hammer-time:settings:v1', '{"muted":"yes","tutorialDone":7,"seen":["trr",4],"unlockAll":"yes"}');
    expect(loadSettings(s)).toEqual({ ...BASE, seen: ['trr'] });
  });

  it('offers the tutorial to new players only, until it is finished or replayed', () => {
    expect(tutorialPending(BASE, false)).toBe(true);
    // A save from before the tutorial existed counts as done.
    expect(tutorialPending(BASE, true)).toBe(false);
    expect(tutorialPending({ ...BASE, tutorialDone: true }, false)).toBe(false);
    // Replay from How to play.
    expect(tutorialPending({ ...BASE, tutorialDone: false }, true)).toBe(true);
  });

  it('remembers volume, the hum switch, commendations and the mix, and clamps nonsense', () => {
    const s = memoryStorage();
    saveSettings({ ...BASE, volume: 0.35, hum: false, achievements: ['crowd'], mix: { hit: 1.4 } }, s);
    expect(loadSettings(s)).toMatchObject({ volume: 0.35, hum: false, achievements: ['crowd'], mix: { hit: 1.4 } });
    s.setItem('hammer-time:settings:v1', '{"volume":7,"hum":"no","mix":{"hit":9,"flip":"loud"}}');
    expect(loadSettings(s)).toMatchObject({ volume: 1, hum: true, mix: { hit: 2 } });
  });

  it('remembers which mechanics have been met and the unlock switch', () => {
    const s = memoryStorage();
    saveSettings({ ...BASE, seen: ['refresh', 'trr'], unlockAll: true }, s);
    expect(loadSettings(s)).toEqual({ ...BASE, seen: ['refresh', 'trr'], unlockAll: true });
  });
});
