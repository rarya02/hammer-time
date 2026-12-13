import { describe, expect, it } from 'vitest';
import type { StorageLike } from './progress';
import { RUN_SPEEDS, introPending, loadSettings, saveSettings, tutorialPending, withoutProgress, type Settings } from './settings';

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const BASE: Settings = { muted: false, seen: [], unlockAll: false, volume: 0.8, hum: true, music: 0.7, effects: 1, motion: 'system', shake: true, speed: 12, achievements: [], mix: {} };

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

  it('remembers the music volume and clamps nonsense', () => {
    const s = memoryStorage();
    expect(loadSettings(s).music).toBe(0.7);
    saveSettings({ ...BASE, music: 0.25 }, s);
    expect(loadSettings(s).music).toBe(0.25);
    s.setItem('hammer-time:settings:v1', '{"music":-3}');
    expect(loadSettings(s).music).toBe(0);
    s.setItem('hammer-time:settings:v1', '{"music":"loud"}');
    expect(loadSettings(s).music).toBe(0.7);
  });

  it('plays the intro by itself once, and only for a player with nothing saved', () => {
    expect(introPending(BASE, false)).toBe(true);
    const s = memoryStorage();
    saveSettings({ ...BASE, introSeen: true }, s);
    expect(loadSettings(s).introSeen).toBe(true);
    expect(introPending(loadSettings(s), false)).toBe(false);
    // Saved progress, or a tutorial already finished or skipped: never unasked.
    expect(introPending(BASE, true)).toBe(false);
    expect(introPending({ ...BASE, tutorialDone: true }, false)).toBe(false);
    // Anything but true is not a record of having seen it.
    s.setItem('hammer-time:settings:v1', '{"introSeen":"yes"}');
    expect(loadSettings(s).introSeen).toBeUndefined();
  });

  it('remembers which mechanics have been met and the unlock switch', () => {
    const s = memoryStorage();
    saveSettings({ ...BASE, seen: ['refresh', 'trr'], unlockAll: true }, s);
    expect(loadSettings(s)).toEqual({ ...BASE, seen: ['refresh', 'trr'], unlockAll: true });
  });

  it('remembers the effects volume, the motion override, the shake switch and the run speed, and throws out nonsense', () => {
    const s = memoryStorage();
    expect(loadSettings(s)).toMatchObject({ effects: 1, motion: 'system', shake: true, speed: 12 });
    saveSettings({ ...BASE, effects: 0.4, motion: 'reduce', shake: false, speed: 60 }, s);
    expect(loadSettings(s)).toMatchObject({ effects: 0.4, motion: 'reduce', shake: false, speed: 60 });
    saveSettings({ ...BASE, motion: 'full' }, s);
    expect(loadSettings(s).motion).toBe('full');
    s.setItem('hammer-time:settings:v1', '{"effects":9,"motion":"sideways","shake":"no","speed":13}');
    expect(loadSettings(s)).toMatchObject({ effects: 1, motion: 'system', shake: true, speed: 12 });
    // Every speed on the dial can be the default.
    for (const speed of RUN_SPEEDS) {
      saveSettings({ ...BASE, speed }, s);
      expect(loadSettings(s).speed).toBe(speed);
    }
  });

  it('can be wiped back to a first visit without losing how the game sounds and looks', () => {
    const played: Settings = {
      ...BASE,
      muted: true,
      tutorialDone: true,
      introSeen: true,
      seen: ['refresh', 'trr'],
      unlockAll: true,
      volume: 0.3,
      hum: false,
      music: 0.2,
      effects: 0.6,
      motion: 'reduce',
      shake: false,
      speed: 32,
      achievements: ['crowd'],
      mix: { hit: 1.4 },
    };
    const wiped = withoutProgress(played);
    expect(wiped).toEqual({ ...BASE, muted: true, volume: 0.3, hum: false, music: 0.2, effects: 0.6, motion: 'reduce', shake: false, speed: 32, mix: { hit: 1.4 } });
    expect('tutorialDone' in wiped).toBe(false);
    expect('introSeen' in wiped).toBe(false);
    // The intro and the tutorial are on offer again.
    expect(introPending(wiped, false)).toBe(true);
    expect(tutorialPending(wiped, false)).toBe(true);
  });
});
