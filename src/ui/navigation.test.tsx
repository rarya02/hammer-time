// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MECHANICS } from '../game/mechanics';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { App } from './App';
import { prefersReducedMotion, setMotion, shakeAllowed } from './motion';
import * as sound from './sound';

/**
 * Getting around: the settings panel, the pause menu, what Escape closes
 * first, the ways back, and what the contract music is told as a run goes.
 */

vi.mock('./sound', async (original) => {
  const real = await original<typeof import('./sound')>();
  return {
    ...real,
    unlockAudio: vi.fn(),
    setMusic: vi.fn(),
    setMusicVolume: vi.fn(),
    setVolume: vi.fn(),
    setEffectsVolume: vi.fn(),
    setHum: vi.fn(),
    setMuted: vi.fn(),
    setContractMusic: vi.fn(),
    setContractIntensity: vi.fn(),
  };
});

let systemReduced = false;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = ((q: string) => ({
    matches: systemReduced && q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
  window.scrollTo = (() => {}) as never;
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
  systemReduced = false;
  setMotion('system', true);
  vi.clearAllMocks();
});

afterEach(() => cleanup());

/** A returning player who has met every mechanic, so no callout is in the way. */
const PLAYED = { muted: true, tutorialDone: true, introSeen: true, seen: MECHANICS.map((m) => m.id) };
const cleared = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { completed: true, stars: 3 }]));
const ACT1 = cleared(...ATTACK_LEVELS.map((l) => l.id));

function open(hash: string, progress: Record<string, unknown> = {}, settings: Record<string, unknown> = PLAYED) {
  localStorage.setItem('hammer-time:settings:v1', JSON.stringify(settings));
  localStorage.setItem('hammer-time:progress:v1', JSON.stringify(progress));
  window.location.hash = hash;
  return render(<App />);
}
/** Follow a change of screen. jsdom reports it late, so the tests report it themselves. */
async function follow() {
  await act(async () => {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}
async function go(hash: string) {
  window.location.hash = hash;
  await follow();
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const escape = () => fireEvent.keyDown(window, { key: 'Escape' });
const saved = (key: 'settings' | 'progress') => JSON.parse(localStorage.getItem(`hammer-time:${key}:v1`) ?? '{}');
const panel = () => document.querySelector<HTMLElement>('dialog.settings');
const pause = () => document.querySelector<HTMLElement>('dialog.pause');
/** The small plate Escape puts up in the intro and the tutorial before it skips anything. */
const skipPrompt = () => document.querySelector<HTMLElement>('dialog.skip-prompt');
/** Enter, pressed on whatever has the focus, as the browser delivers it. */
const enter = () => fireEvent.keyDown(document.activeElement ?? window, { key: 'Enter' });
const manual = () => document.querySelector<HTMLElement>('.manual-dialog');
const sheet = () => document.querySelector<HTMLElement>('.result-sheet');
const inPause = (name: string | RegExp) => within(pause()!).getByRole('button', { name });
const inPanel = () => within(panel()!);
const openMenu = () => fireEvent.click(document.querySelector('.menu-btn')!);
/** The panel behind the three-line button on the title and on the map. */
const gameMenu = () => document.querySelector<HTMLElement>('dialog.game-menu');
const inMenu = (name: string | RegExp) => within(gameMenu()!).getByRole('button', { name });
const openSettings = () => fireEvent.click(screen.getAllByRole('button', { name: /^Settings/ })[0]);
const runKey = () => document.querySelector('.deck .runbtn')!.textContent;
const ticks = () => document.querySelector('.stat-grid dd')!.textContent;
const lastContract = () => vi.mocked(sound.setContractMusic).mock.calls.at(-1);
const lastMusic = () => vi.mocked(sound.setMusic).mock.calls.at(-1)?.[0];

describe('the settings panel', () => {
  it('opens from the title menu, the campaign map and the pause menu, and is the same panel each time', async () => {
    open('#/');
    expect(panel()).toBeNull();
    openMenu();
    fireEvent.click(inMenu(/^Settings/));
    for (const group of ['Sound', 'Display', 'Game', 'About']) expect(inPanel().getByRole('heading', { name: group })).toBeTruthy();
    fireEvent.click(inPanel().getByRole('button', { name: /^Done/ }));
    expect(panel()).toBeNull();

    await go('#/bench');
    openSettings();
    expect(inPanel().getByRole('heading', { name: 'Settings' })).toBeTruthy();
    escape();
    expect(panel()).toBeNull();

    await go('#/attack/sandwich');
    openMenu();
    fireEvent.click(inPause('Settings'));
    expect(inPanel().getByRole('heading', { name: 'Sound' })).toBeTruthy();
  });

  it('has no Save button: every control is remembered and applied as it is moved', () => {
    open('#/bench');
    openSettings();
    expect(inPanel().queryByRole('button', { name: /save/i })).toBeNull();
    expect(panel()!.textContent).toContain('Changes apply at once and are remembered.');
  });

  it('keeps the sound controls in one place, off the map', () => {
    open('#/bench');
    expect(document.getElementById('volume')).toBeNull();
    expect(screen.queryByRole('switch', { name: /Bench hum/ })).toBeNull();
    expect(screen.queryByRole('switch', { name: /Unlock/ })).toBeNull();
    openSettings();
    expect(document.getElementById('volume')).not.toBeNull();
  });

  it('remembers and applies the master, music and effects volumes', () => {
    open('#/bench', {}, { ...PLAYED, muted: false });
    openSettings();
    fireEvent.change(inPanel().getByLabelText('Volume'), { target: { value: '0.35' } });
    expect(saved('settings').volume).toBe(0.35);
    expect(sound.setVolume).toHaveBeenLastCalledWith(0.35);
    fireEvent.change(inPanel().getByLabelText('Music'), { target: { value: '0.2' } });
    expect(saved('settings').music).toBe(0.2);
    expect(sound.setMusicVolume).toHaveBeenLastCalledWith(0.2);
    fireEvent.change(inPanel().getByLabelText('Effects'), { target: { value: '0.6' } });
    expect(saved('settings').effects).toBe(0.6);
    expect(sound.setEffectsVolume).toHaveBeenLastCalledWith(0.6);

    cleanup();
    vi.clearAllMocks();
    render(<App />);
    // Applied again on the next visit, before the panel is ever opened.
    expect(sound.setVolume).toHaveBeenLastCalledWith(0.35);
    expect(sound.setMusicVolume).toHaveBeenLastCalledWith(0.2);
    expect(sound.setEffectsVolume).toHaveBeenLastCalledWith(0.6);
    openSettings();
    expect((inPanel().getByLabelText('Volume') as HTMLInputElement).value).toBe('0.35');
    expect((inPanel().getByLabelText('Music') as HTMLInputElement).value).toBe('0.2');
    expect((inPanel().getByLabelText('Effects') as HTMLInputElement).value).toBe('0.6');
  });

  it('remembers and applies the bench hum switch and the mute-all switch', () => {
    open('#/bench', {}, { ...PLAYED, muted: false });
    openSettings();
    const hum = inPanel().getByRole('switch', { name: /Bench hum/ });
    expect(hum.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(hum);
    expect(saved('settings').hum).toBe(false);
    expect(sound.setHum).toHaveBeenLastCalledWith(false);
    expect(hum.getAttribute('aria-checked')).toBe('false');

    const mute = inPanel().getByRole('switch', { name: /Mute all/ });
    expect(mute.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(mute);
    expect(saved('settings').muted).toBe(true);
    expect(sound.setMuted).toHaveBeenLastCalledWith(true);
    expect(mute.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(mute);
    expect(saved('settings').muted).toBe(false);
    expect(sound.setMuted).toHaveBeenLastCalledWith(false);
  });

  it('lets reduce motion overrule the device either way, and remembers it', () => {
    open('#/bench');
    openSettings();
    const choice = (name: string) => inPanel().getByRole('radio', { name }) as HTMLInputElement;
    expect(choice('System').checked).toBe(true);
    expect(prefersReducedMotion()).toBe(false);
    expect(document.documentElement.dataset.motion).toBeUndefined();

    // The device says full motion. The game says less.
    fireEvent.click(choice('On'));
    expect(prefersReducedMotion()).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('reduce');
    expect(saved('settings').motion).toBe('reduce');
    expect(panel()!.querySelector('[data-motion-now]')!.getAttribute('data-motion-now')).toBe('reduced');

    // The device says less. The game says full motion.
    systemReduced = true;
    fireEvent.click(choice('Off'));
    expect(prefersReducedMotion()).toBe(false);
    expect(document.documentElement.dataset.motion).toBe('full');
    expect(saved('settings').motion).toBe('full');
    expect(panel()!.querySelector('[data-motion-now]')!.getAttribute('data-motion-now')).toBe('full');

    // Back to following the device, which wants less.
    fireEvent.click(choice('System'));
    expect(prefersReducedMotion()).toBe(true);
    expect(document.documentElement.dataset.motion).toBeUndefined();
    expect(saved('settings').motion).toBe('system');

    // Remembered, and applied before anything is drawn on the next visit.
    fireEvent.click(choice('Off'));
    cleanup();
    setMotion('system', true);
    render(<App />);
    expect(document.documentElement.dataset.motion).toBe('full');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('remembers and applies the screen shake switch, and never shakes when motion is reduced', () => {
    open('#/bench');
    expect(shakeAllowed()).toBe(true);
    openSettings();
    const shake = inPanel().getByRole('switch', { name: /Screen shake/ });
    fireEvent.click(shake);
    expect(shakeAllowed()).toBe(false);
    expect(saved('settings').shake).toBe(false);
    fireEvent.click(shake);
    expect(shakeAllowed()).toBe(true);
    fireEvent.click(inPanel().getByRole('radio', { name: 'On' }));
    expect(shakeAllowed()).toBe(false);
    expect(shake.textContent).toContain('motion is reduced');

    fireEvent.click(inPanel().getByRole('radio', { name: 'System' }));
    fireEvent.click(shake);
    cleanup();
    setMotion('system', true);
    render(<App />);
    expect(shakeAllowed()).toBe(false);
  });

  it('remembers the default run speed and starts every run at it', async () => {
    open('#/bench');
    openSettings();
    const speed = inPanel().getByLabelText('Default run speed') as HTMLInputElement;
    expect(speed.getAttribute('aria-valuetext')).toBe('12 ticks per second');
    fireEvent.change(speed, { target: { value: '7' } });
    expect(saved('settings').speed).toBe(60);
    expect(speed.getAttribute('aria-valuetext')).toBe('60 ticks per second');
    escape();

    const deckSpeed = () => document.querySelector('.deck .fader.speed output')!.textContent;
    await go('#/attack/sandwich');
    expect(deckSpeed()).toBe('60/s');
    await go(`#/defend/${DEFEND_LEVELS[0].id}`);
    expect(deckSpeed()).toBe('60/s');
    await go('#/sandbox');
    expect(deckSpeed()).toBe('60/s');
  });

  it('unlocks every contract with one switch, and seals them again', () => {
    open('#/bench');
    expect(screen.queryByRole('link', { name: /Contract 07/ })).toBeNull();
    openSettings();
    const unlock = inPanel().getByRole('switch', { name: /Unlock all contracts/ });
    fireEvent.click(unlock);
    expect(saved('settings').unlockAll).toBe(true);
    expect(screen.getByRole('link', { name: /Contract 07/ })).not.toBeNull();
    expect(screen.getByRole('link', { name: /Contract 10/ })).not.toBeNull();
    fireEvent.click(unlock);
    expect(saved('settings').unlockAll).toBe(false);
    expect(screen.queryByRole('link', { name: /Contract 07/ })).toBeNull();
  });

  it('replays the intro, and comes back to where it was opened', async () => {
    open('#/bench', cleared('first-hammer'));
    openSettings();
    fireEvent.click(inPanel().getByRole('button', { name: 'Replay the intro' }));
    expect(window.location.hash).toBe('#/intro');
    await follow();
    expect(panel()).toBeNull();
    expect(document.querySelector('.intro')).not.toBeNull();
    click(/^Skip/);
    await follow();
    expect(window.location.hash).toBe('#/bench');
  });

  it('resets progress only after a second, separate confirmation', async () => {
    open('#/bench', cleared('first-hammer', 'sandwich'), { ...PLAYED, volume: 0.35, motion: 'reduce', unlockAll: true, achievements: ['crowd'] });
    openSettings();
    expect(inPanel().queryByRole('button', { name: 'Erase progress' })).toBeNull();
    fireEvent.click(inPanel().getByRole('button', { name: 'Reset progress' }));
    // Asking is not doing.
    expect(saved('progress')['first-hammer'].completed).toBe(true);
    expect(inPanel().getByRole('group', { name: 'Reset progress' }).textContent).toContain('This cannot be undone.');
    fireEvent.click(inPanel().getByRole('button', { name: 'Keep it' }));
    expect(inPanel().queryByRole('button', { name: 'Erase progress' })).toBeNull();
    expect(saved('progress')['first-hammer'].completed).toBe(true);
    expect(saved('settings').achievements).toContain('crowd');

    fireEvent.click(inPanel().getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(inPanel().getByRole('button', { name: 'Erase progress' }));
    await follow();
    expect(saved('progress')).toEqual({});
    const after = saved('settings');
    expect(after).toMatchObject({ seen: [], achievements: [], unlockAll: false, volume: 0.35, motion: 'reduce', muted: true });
    expect('tutorialDone' in after).toBe(false);
    expect('introSeen' in after).toBe(false);
    // Back at the title, as a new player: nothing to continue, and the panel is shut.
    expect(window.location.hash).toBe('#/');
    expect(panel()).toBeNull();
    expect(screen.queryByRole('button', { name: /^Continue/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Play/ }).textContent).toContain('Contract 01 / TALC');
    await go('#/bench');
    expect(screen.queryByRole('link', { name: /Contract 02/ })).toBeNull();
  });

  it('points at the sources, the code and the sound mixer', () => {
    open('#/bench');
    openSettings();
    const link = (name: string) => inPanel().getByRole('link', { name }).getAttribute('href');
    expect(link('How real is this?')).toBe('#/how-real');
    expect(link('Source')).toBe('https://github.com/rarya02/hammer-time');
    expect(link('Sound mixer')).toBe('#/mixer');
  });

  it('closes when the screen changes underneath it', async () => {
    open('#/bench');
    openSettings();
    await go('#/how-real');
    expect(panel()).toBeNull();
  });
});

describe('what Escape closes first', () => {
  it('puts away a callout before it opens the pause menu', () => {
    open('#/attack/sandwich', {}, { muted: true, tutorialDone: true, seen: [] });
    let callouts = 0;
    while (document.querySelector('.callout')) {
      escape();
      expect(pause()).toBeNull();
      if (++callouts > 6) throw new Error('the callouts never ran out');
    }
    expect(callouts).toBeGreaterThan(0);
    escape();
    expect(pause()).not.toBeNull();
    escape();
    expect(pause()).toBeNull();
  });

  it('closes the Field Manual and leaves the pause menu shut', () => {
    open('#/attack/sandwich');
    click('Manual');
    expect(manual()).not.toBeNull();
    escape();
    expect(manual()).toBeNull();
    expect(pause()).toBeNull();
    // The M key opens it too, and Escape closes that just the same.
    fireEvent.keyDown(window, { key: 'm' });
    expect(manual()).not.toBeNull();
    escape();
    expect(manual()).toBeNull();
    expect(pause()).toBeNull();
  });

  it('closes settings before the pause menu underneath it, one press each', () => {
    open('#/attack/sandwich');
    escape();
    fireEvent.click(inPause('Settings'));
    expect(panel()).not.toBeNull();
    escape();
    expect(panel()).toBeNull();
    expect(pause()).not.toBeNull();
    escape();
    expect(pause()).toBeNull();
    // Nothing is left over: the next press opens the menu again.
    escape();
    expect(pause()).not.toBeNull();
  });

  it('closes the Field Manual before the pause menu it was opened from', () => {
    open('#/attack/sandwich');
    escape();
    fireEvent.click(inPause('Field Manual'));
    expect(manual()).not.toBeNull();
    escape();
    expect(manual()).toBeNull();
    expect(pause()).not.toBeNull();
    escape();
    expect(pause()).toBeNull();
  });

  it('closes the reset confirmation along with the panel, and erases nothing', () => {
    open('#/bench', cleared('first-hammer'));
    openSettings();
    fireEvent.click(inPanel().getByRole('button', { name: 'Reset progress' }));
    escape();
    expect(panel()).toBeNull();
    expect(saved('progress')['first-hammer'].completed).toBe(true);
    openSettings();
    expect(inPanel().queryByRole('button', { name: 'Erase progress' })).toBeNull();
  });

  it('asks before it skips the tutorial: Enter skips, Escape again stays', () => {
    open('#/attack/first-hammer', {}, { muted: true, introSeen: true });
    const coach = () => document.querySelector('.coach');
    expect(coach()).not.toBeNull();

    // One press only asks. Nothing is skipped and nothing is saved.
    escape();
    expect(skipPrompt()).not.toBeNull();
    expect(skipPrompt()!.textContent).toContain('Skip?');
    expect(skipPrompt()!.textContent).toContain('the tutorial');
    expect(coach()).not.toBeNull();
    expect(saved('settings').tutorialDone).toBeUndefined();
    // The key that skips has the focus, so Enter is all it takes.
    expect(document.activeElement?.textContent).toMatch(/^Skip/);
    // Space does not: it is the key a player hammers with, and a stray one must not skip. The press is swallowed.
    expect(fireEvent.keyDown(document.activeElement!, { key: ' ' })).toBe(false);
    expect(fireEvent.keyUp(document.activeElement!, { key: ' ' })).toBe(false);
    expect(skipPrompt()).not.toBeNull();
    expect(coach()).not.toBeNull();

    // Escape again stays: the prompt goes, the tutorial is still teaching, and the pause menu has not opened.
    escape();
    expect(skipPrompt()).toBeNull();
    expect(coach()).not.toBeNull();
    expect(pause()).toBeNull();
    expect(saved('settings').tutorialDone).toBeUndefined();

    // So does the Stay key, by a click or by Enter on it.
    escape();
    fireEvent.keyDown(within(skipPrompt()!).getByRole('button', { name: /^Stay/ }), { key: 'Enter' });
    expect(coach()).not.toBeNull();
    fireEvent.click(within(skipPrompt()!).getByRole('button', { name: /^Stay/ }));
    expect(skipPrompt()).toBeNull();
    expect(coach()).not.toBeNull();

    // Escape, then Enter, skips.
    escape();
    enter();
    expect(skipPrompt()).toBeNull();
    expect(coach()).toBeNull();
    expect(saved('settings').tutorialDone).toBe(true);
    // With the tutorial gone, Escape is the pause menu's again.
    expect(pause()).toBeNull();
    escape();
    expect(pause()).not.toBeNull();
  });

  it('skips the tutorial at once from its own Skip button, with no prompt', () => {
    open('#/attack/first-hammer', {}, { muted: true, introSeen: true });
    click('Skip tutorial');
    expect(skipPrompt()).toBeNull();
    expect(document.querySelector('.coach')).toBeNull();
    expect(saved('settings').tutorialDone).toBe(true);
  });

  it('keeps the tutorial keys quiet while the prompt is up', () => {
    open('#/attack/first-hammer', {}, { muted: true, introSeen: true });
    click(/Row 5, attacker/);
    const before = runKey();
    escape();
    expect(skipPrompt()).not.toBeNull();
    // Space would start the run and M would open the manual.
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyDown(window, { key: 'm' });
    expect(manual()).toBeNull();
    escape();
    expect(skipPrompt()).toBeNull();
    expect(runKey()).toBe(before);
    // With the prompt gone, Space is the run key's again.
    fireEvent.keyDown(window, { key: ' ' });
    expect(runKey()).not.toBe(before);
  });

  it('asks before it skips the intro, and does nothing on a screen with nothing to close', async () => {
    // The intro takes presses closer together than a quarter of a second as one, so the clock moves on between them.
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 1000));
    open('#/intro/bug', cleared('first-hammer'));
    const intro = () => document.querySelector('.intro');
    const where = () => document.querySelector('.intro-where')!.textContent;
    expect(intro()).not.toBeNull();
    click(/^Next/);
    const here = where();

    // One press only asks.
    escape();
    await follow();
    expect(skipPrompt()).not.toBeNull();
    expect(skipPrompt()!.textContent).toContain('Skip?');
    expect(intro()).not.toBeNull();
    // The intro waits behind the prompt: its own keys do nothing.
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: ' ' });
    expect(where()).toBe(here);

    // Escape again stays, on the same beat.
    escape();
    await follow();
    expect(skipPrompt()).toBeNull();
    expect(intro()).not.toBeNull();
    expect(where()).toBe(here);
    expect(window.location.hash).toBe('#/intro/bug');
    // And the intro's keys work again.
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(where()).not.toBe(here);

    // Escape, then Enter, skips.
    escape();
    enter();
    await follow();
    expect(skipPrompt()).toBeNull();
    expect(intro()).toBeNull();

    await go('#/intro/bug');
    // The Skip button on the page is a deliberate press: it skips at once.
    click(/^Skip intro/);
    await follow();
    expect(skipPrompt()).toBeNull();
    expect(intro()).toBeNull();

    await go('#/bench');
    expect(escape()).toBe(true);
    expect(pause()).toBeNull();
    expect(panel()).toBeNull();
    expect(window.location.hash).toBe('#/bench');
    now.mockRestore();
  });

  it('keeps the bench keys quiet while a menu is open', () => {
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    escape();
    // Space would start the run, R would clear the pattern, S would step.
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyDown(window, { key: 's' });
    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.keyDown(window, { key: 'm' });
    expect(manual()).toBeNull();
    escape();
    expect(runKey()).toBe('Run');
    expect(ticks()).toBe('0/128');
    expect(document.querySelectorAll('.chip').length).toBe(1);
  });
});

describe('the pause menu', () => {
  it('opens with Escape or the Menu button, and offers the same six ways on, in order', () => {
    open('#/attack/sandwich');
    expect(pause()).toBeNull();
    openMenu();
    expect(within(pause()!).getByRole('heading', { name: 'Paused' })).toBeTruthy();
    expect(pause()!.textContent).toContain('Act 1 / Contract 02 / CV14 GYPSUM');
    const names = within(pause()!)
      .getAllByRole('button')
      .map((b) => b.textContent!.replace(/(back to the bench|the run continues)$/, '').trim());
    expect(names).toEqual(['Resume', 'Restart contract', 'Settings', 'Field Manual', 'Campaign map', 'Quit to title']);
    fireEvent.click(inPause(/^Resume/));
    expect(pause()).toBeNull();
    escape();
    expect(pause()).not.toBeNull();
  });

  it('has a second Menu key in the deck, for a thumb', () => {
    open('#/attack/sandwich');
    const deckKey = document.querySelector<HTMLElement>('.deck .deck-menu')!;
    expect(deckKey.textContent).toBe('Menu');
    fireEvent.click(deckKey);
    expect(pause()).not.toBeNull();
  });

  it('pauses a run that is going, and Resume sets it going again', () => {
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    click('Run');
    expect(runKey()).toBe('Pause');
    escape();
    // The deck behind the menu shows the run stopped.
    expect(runKey()).not.toBe('Pause');
    expect(pause()!.textContent).toContain('the run continues');
    fireEvent.click(inPause(/^Resume/));
    expect(pause()).toBeNull();
    expect(runKey()).toBe('Pause');
  });

  it('does not start a run that was not going', () => {
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    escape();
    expect(pause()!.textContent).toContain('back to the bench');
    escape();
    expect(runKey()).toBe('Run');
    expect(ticks()).toBe('0/128');
  });

  it('restarts the contract: the run is cleared and the pattern is kept', () => {
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    for (let i = 0; i < 5; i++) click('Step');
    expect(ticks()).toBe('5/128');
    escape();
    fireEvent.click(inPause('Restart contract'));
    expect(pause()).toBeNull();
    expect(ticks()).toBe('0/128');
    expect(runKey()).toBe('Run');
    expect(screen.queryByRole('button', { name: /Step 1: row 5\. Remove\./ })).not.toBeNull();
  });

  it('leaves for the campaign map or the title', async () => {
    open('#/attack/sandwich');
    escape();
    fireEvent.click(inPause('Campaign map'));
    expect(window.location.hash).toBe('#/bench');
    await follow();
    expect(pause()).toBeNull();
    expect(screen.getByText(/of 27 stars/)).toBeTruthy();

    await go('#/attack/sandwich');
    escape();
    fireEvent.click(inPause('Quit to title'));
    expect(window.location.hash).toBe('#/');
    await follow();
    expect(pause()).toBeNull();
    expect(document.querySelector('.title2')).not.toBeNull();
  });

  it('is on every contract and in the sandbox', async () => {
    open('#/bench', ACT1);
    for (const level of [...ATTACK_LEVELS, ...DEFEND_LEVELS]) {
      await go(`#/${level.kind}/${level.id}`);
      expect(document.querySelector('.menu-btn'), level.id).not.toBeNull();
      escape();
      expect(pause(), level.id).not.toBeNull();
      expect(within(pause()!).getAllByRole('button'), level.id).toHaveLength(6);
      escape();
      expect(pause(), level.id).toBeNull();
    }
    await go('#/sandbox');
    escape();
    expect(pause()!.textContent).toContain('Sandbox');
    expect(inPause('Restart the run')).toBeTruthy();
    expect(inPause('Campaign map')).toBeTruthy();
  });

  it('is still there during the tutorial, behind the Menu button', () => {
    open('#/attack/first-hammer', {}, { muted: true, introSeen: true });
    openMenu();
    expect(pause()).not.toBeNull();
    // Escape closes the menu first, and the tutorial is still going underneath.
    escape();
    expect(pause()).toBeNull();
    expect(document.querySelector('.coach')).not.toBeNull();
  });
});

describe('the three-line button', () => {
  const corner = () => document.querySelector<HTMLElement>('.menu-btn')!;
  /** A key pressed on the thing that has the focus, as the browser delivers it. */
  const press = (key: string) => fireEvent.keyDown(document.activeElement ?? window, { key });

  it('is the same button in the same corner on the title, the map, every contract and the sandbox', async () => {
    open('#/', cleared('first-hammer'));
    const places: Array<[string, string]> = [
      ['#/', '.title-corner'],
      ['#/bench', '.bench-top-right'],
      ['#/attack/sandwich', '.bench-top-right'],
      ['#/defend/hold-the-line', '.bench-top-right'],
      ['#/sandbox', '.bench-top-right'],
    ];
    for (const [hash, parent] of places) {
      await go(hash);
      const all = document.querySelectorAll<HTMLElement>(`${parent} .menu-btn`);
      expect(all, hash).toHaveLength(1);
      // The last thing in the corner, so nothing sits to the right of it.
      expect(all[0].parentElement!.lastElementChild, hash).toBe(all[0]);
      expect(all[0].tagName).toBe('BUTTON');
      expect(all[0].textContent).toBe('Menu');
      expect(all[0].querySelector('.menu-bars')).not.toBeNull();
      expect(all[0].getAttribute('aria-haspopup')).toBe('dialog');
      expect(all[0].tabIndex).toBe(0);
    }
  });

  it('opens the menu on the title and gives the focus back when Escape closes it', () => {
    open('#/');
    corner().focus();
    fireEvent.click(corner());
    expect(gameMenu()).not.toBeNull();
    expect(gameMenu()!.contains(document.activeElement)).toBe(true);
    press('Escape');
    expect(gameMenu()).toBeNull();
    expect(document.activeElement).toBe(corner());
    // Escape with nothing open does nothing here: the title has nothing to pause.
    press('Escape');
    expect(gameMenu()).toBeNull();
  });

  it('opens the same panel on the map, with the ways off the map in it', async () => {
    open('#/bench', cleared('first-hammer'));
    corner().focus();
    fireEvent.click(corner());
    const names = [...gameMenu()!.querySelectorAll('.menu-keys > *')].map((el) => el.firstChild!.textContent!.trim());
    expect(names).toEqual(['Title', 'How to play', 'What is Rowhammer?', 'The story so far', 'Field Manual', 'Settings', 'How real is this?', 'Source']);
    expect(within(gameMenu()!).getByRole('switch', { name: /Sound/ })).toBeTruthy();
    press('Escape');
    expect(gameMenu()).toBeNull();
    expect(document.activeElement).toBe(corner());
    fireEvent.click(corner());
    fireEvent.click(inMenu(/^Title/));
    expect(window.location.hash).toBe('#/');
    await follow();
    expect(gameMenu()).toBeNull();
  });

  it('opens the pause menu on a contract, and gives the focus back there too', () => {
    open('#/attack/sandwich');
    corner().focus();
    fireEvent.click(corner());
    expect(pause()).not.toBeNull();
    expect(gameMenu()).toBeNull();
    press('Escape');
    expect(pause()).toBeNull();
    expect(document.activeElement).toBe(corner());
  });

  it('closes what was opened from the menu first, then the menu, one press each', () => {
    open('#/');
    openMenu();
    fireEvent.click(inMenu(/^Settings/));
    expect(panel()).not.toBeNull();
    escape();
    expect(panel()).toBeNull();
    expect(gameMenu()).not.toBeNull();
    fireEvent.click(inMenu(/^How to play/));
    const how = () => screen.queryByRole('heading', { name: /How to play/ });
    expect(how()).not.toBeNull();
    escape();
    expect(how()).toBeNull();
    expect(gameMenu()).not.toBeNull();
    escape();
    expect(gameMenu()).toBeNull();
  });

  it('switches the sound from the menu, and remembers it', () => {
    open('#/bench');
    openMenu();
    const sw = () => within(gameMenu()!).getByRole('switch', { name: /Sound/ });
    expect(sw().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw());
    expect(sw().getAttribute('aria-checked')).toBe('true');
    expect(saved('settings').muted).toBe(false);
  });
});

describe('where you are', () => {
  const where = () => within(screen.getByRole('navigation', { name: 'Where you are' }));
  const stepTo = (to: 'prev' | 'next') => document.querySelector<HTMLElement>(`.where [data-where="${to}"]`);

  it('names the act, the contract number and the chip, with the map one step back', () => {
    open('#/attack/sandwich');
    expect(where().getByRole('link', { name: 'Map' }).getAttribute('href')).toBe('#/bench');
    const crumbs = where().getAllByRole('listitem').map((li) => li.textContent);
    expect(crumbs).toEqual(['Map', 'Act 1', 'Contract 02 GYPSUM']);
    expect(document.querySelector('.crumbs [aria-current="page"]')!.textContent).toBe('Contract 02 GYPSUM');
  });

  it('has arrows to the contracts on either side, and only opens the ones that are unlocked', async () => {
    open('#/attack/sandwich', cleared('first-hammer'));
    expect(stepTo('prev')!.getAttribute('href')).toBe('#/attack/first-hammer');
    expect(stepTo('prev')!.getAttribute('aria-label')).toBe('Previous contract: 01 TALC');
    // Contract 03 is sealed until this one is closed: an arrow that says so, not a link.
    expect(stepTo('next')!.tagName).toBe('SPAN');
    expect(stepTo('next')!.textContent).toContain('Next contract: 03, sealed.');

    cleanup();
    open('#/attack/sandwich', cleared('first-hammer', 'sandwich'));
    expect(stepTo('next')!.getAttribute('href')).toBe('#/attack/faster-refresh');

    // The first contract has nothing before it, and the last has nothing after.
    await go('#/attack/first-hammer');
    expect(stepTo('prev')).toBeNull();
    expect(stepTo('next')!.getAttribute('href')).toBe('#/attack/sandwich');
    cleanup();
    open(`#/defend/${DEFEND_LEVELS.at(-1)!.id}`, ACT1, { ...PLAYED, unlockAll: true });
    expect(stepTo('next')).toBeNull();
    expect(stepTo('prev')!.getAttribute('href')).toBe(`#/defend/${DEFEND_LEVELS.at(-2)!.id}`);
  });

  it('carries on from Act 1 into Act 2, and says which act this is', () => {
    open(`#/defend/${DEFEND_LEVELS[0].id}`, ACT1);
    const crumbs = where().getAllByRole('listitem').map((li) => li.textContent);
    expect(crumbs[1]).toBe('Act 2');
    expect(crumbs[2]).toMatch(/^Contract 08 /);
    expect(stepTo('prev')!.getAttribute('href')).toBe(`#/attack/${ATTACK_LEVELS.at(-1)!.id}`);
  });

  it('opens every arrow with unlock all, and calls the sandbox the sandbox', async () => {
    open('#/attack/sandwich', {}, { ...PLAYED, unlockAll: true });
    expect(stepTo('next')!.getAttribute('href')).toBe('#/attack/faster-refresh');
    await go('#/sandbox');
    expect(where().getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Map', 'Sandbox']);
    expect(stepTo('prev')).toBeNull();
    expect(stepTo('next')).toBeNull();
  });
});

describe('the result sheet', () => {
  const offers = () => [...sheet()!.querySelectorAll<HTMLElement>('.sheet-actions > button, .sheet-actions > a')].map((el) => el.textContent!.replace(/ \(.*\)$/, ''));

  it('offers Next contract, Retry and Campaign map after a win, and Next goes on', async () => {
    open('#/attack/sandwich', cleared('first-hammer'));
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    click('Skip to end');
    await waitFor(() => expect(sheet()).not.toBeNull(), { timeout: 3000 });
    expect(offers()).toEqual(['Next contract', 'Retry', 'Campaign map']);
    expect(within(sheet()!).getByRole('link', { name: 'Campaign map' }).getAttribute('href')).toBe('#/bench');
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Next contract' }));
    expect(window.location.hash).toBe('#/attack/faster-refresh');
  });

  it('offers the same three after a fail, with Next sealed until the contract is closed', async () => {
    open('#/attack/first-hammer');
    click(/Row 10, attacker/);
    click('Skip to end');
    await waitFor(() => expect(sheet()).not.toBeNull(), { timeout: 3000 });
    expect(offers()).toEqual(['Retry', 'Next contract', 'Campaign map']);
    const next = within(sheet()!).getByRole('button', { name: /Next contract/ }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(next.textContent).toContain('sealed until this contract is closed');
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Retry' }));
    expect(sheet()).toBeNull();
    expect(ticks()).toBe('0/128');
  });

  it('lets a player who closed the contract before go on after a fail', async () => {
    open('#/attack/first-hammer', cleared('first-hammer'));
    click(/Row 10, attacker/);
    click('Skip to end');
    await waitFor(() => expect(sheet()).not.toBeNull(), { timeout: 3000 });
    const next = within(sheet()!).getByRole('button', { name: 'Next contract' }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(window.location.hash).toBe('#/attack/sandwich');
  });
});

describe('the ways back', () => {
  it('goes from the title to the map and from the map to the title', async () => {
    open('#/', cleared('first-hammer'));
    openMenu();
    fireEvent.click(inMenu(/^Campaign map/));
    expect(window.location.hash).toBe('#/bench');
    await follow();
    expect(gameMenu()).toBeNull();
    const nav = within(screen.getByRole('navigation', { name: 'Navigation' }));
    expect(nav.getByRole('link', { name: 'Title' }).getAttribute('href')).toBe('#/');
    expect(nav.getByRole('button', { name: 'Settings' })).toBeTruthy();
    expect(nav.getByRole('link', { name: 'Manual' }).getAttribute('href')).toBe('#/manual');
  });

  it('goes from an act report back to the map', () => {
    open('#/act/1', ACT1);
    const back = within(screen.getByRole('navigation', { name: 'Back' })).getByRole('link', { name: 'Map' });
    expect(back.getAttribute('href')).toBe('#/bench');
    expect(screen.getAllByRole('link', { name: 'Campaign map' }).every((a) => a.getAttribute('href') === '#/bench')).toBe(true);
  });

  const back = () => within(screen.getByRole('navigation', { name: 'Back' })).getByRole('link');

  it('takes the manual back to where it was opened', async () => {
    open('#/bench');
    await go('#/manual');
    expect(back().textContent).toContain('Map');
    expect(back().getAttribute('href')).toBe('#/bench');

    await go('#/attack/sandwich');
    await go('#/manual');
    expect(back().textContent).toContain('Contract');
    expect(back().getAttribute('href')).toBe('#/attack/sandwich');
  });

  it('takes the sources and the mixer back to where they were opened, too', async () => {
    open('#/');
    await go('#/how-real');
    expect(back().textContent).toContain('Title');
    expect(back().getAttribute('href')).toBe('#/');

    await go('#/bench');
    await go('#/how-real');
    expect(back().getAttribute('href')).toBe('#/bench');

    await go('#/sandbox');
    await go('#/mixer');
    expect(back().textContent).toContain('Sandbox');
    expect(back().getAttribute('href')).toBe('#/sandbox');
  });

  it('has somewhere sensible to go back to when a page is opened cold', () => {
    open('#/manual');
    expect(back().getAttribute('href')).toBe('#/bench');
    cleanup();
    open('#/how-real');
    expect(back().getAttribute('href')).toBe('#/');
    cleanup();
    open('#/mixer');
    expect(back().getAttribute('href')).toBe('#/bench');
  });
});

describe('the contract music follows the run', () => {
  it('is the planning bed until a run starts, then running, then paused', () => {
    open('#/attack/sandwich');
    expect(lastMusic()).toBe('contract');
    expect(lastContract()).toEqual(['attack', 'planning']);
    click(/Row 5, attacker/);
    expect(lastContract()).toEqual(['attack', 'planning']);
    click('Run');
    expect(lastContract()).toEqual(['attack', 'running']);
    // The pause menu thins it out, and Resume brings the run back.
    escape();
    expect(lastContract()).toEqual(['attack', 'paused']);
    fireEvent.click(inPause(/^Resume/));
    expect(lastContract()).toEqual(['attack', 'running']);
  });

  it('is paused while a run is stopped part way, and planning again after a reset', () => {
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    for (let i = 0; i < 3; i++) click('Step');
    expect(lastContract()).toEqual(['attack', 'paused']);
    click('Reset');
    expect(lastContract()).toEqual(['attack', 'planning']);
  });

  it('thins out under the pause menu even when no run is going', () => {
    open('#/attack/sandwich');
    escape();
    expect(lastContract()).toEqual(['attack', 'paused']);
    escape();
    expect(lastContract()).toEqual(['attack', 'planning']);
  });

  it('tightens as the lock bit leaks and relaxes when a refresh fills it back up', () => {
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    const heard = () => vi.mocked(sound.setContractIntensity).mock.calls.map((c) => c[0]);
    expect(heard().at(-1)).toBe(0);
    for (let i = 0; i < 20; i++) click('Step');
    const early = heard().at(-1)!;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(1);
    // It only ever rose on the way here.
    expect(heard()).toEqual([...heard()].sort((a, b) => a - b));
    click('Reset');
    expect(heard().at(-1)).toBe(0);
  });

  it('relaxes at the refresh in the middle of a run', () => {
    // One row next to the lock bit is too slow on this chip: the refresh gets there first.
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    const heard = () => vi.mocked(sound.setContractIntensity).mock.calls.map((c) => c[0]);
    for (let i = 0; i < 63; i++) click('Step');
    const peak = heard().at(-1)!;
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThan(1);
    expect(heard()).toEqual([...heard()].sort((a, b) => a - b));
    // Tick 64 is the refresh.
    for (let i = 0; i < 2; i++) click('Step');
    expect(heard().at(-1)).toBeLessThan(0.1);
    expect(sheet()).toBeNull();
  });

  it('resolves on a win and drops out on a fail, then goes back to planning on a retry', async () => {
    open('#/attack/sandwich', cleared('first-hammer'));
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    click('Skip to end');
    await waitFor(() => expect(lastContract()).toEqual(['attack', 'won']), { timeout: 3000 });
    await waitFor(() => expect(sheet()).not.toBeNull(), { timeout: 3000 });
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Retry' }));
    expect(lastContract()).toEqual(['attack', 'planning']);

    await go('#/attack/first-hammer');
    click(/Row 10, attacker/);
    click('Skip to end');
    await waitFor(() => expect(lastContract()).toEqual(['attack', 'failed']), { timeout: 3000 });
    await waitFor(() => expect(sheet()).not.toBeNull(), { timeout: 3000 });
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Retry' }));
    expect(lastContract()).toEqual(['attack', 'planning']);
  });

  it('has its own variation for Act 2 and for The Wall', async () => {
    open('#/bench', ACT1);
    for (const level of ATTACK_LEVELS.slice(0, -1)) {
      await go(`#/attack/${level.id}`);
      expect(lastContract(), level.id).toEqual(['attack', 'planning']);
    }
    await go(`#/attack/${ATTACK_LEVELS.at(-1)!.id}`);
    expect(lastContract()).toEqual(['wall', 'planning']);
    for (const level of DEFEND_LEVELS) {
      await go(`#/defend/${level.id}`);
      expect(lastContract(), level.id).toEqual(['defend', 'planning']);
    }
    await go('#/sandbox');
    expect(lastContract()).toEqual(['attack', 'planning']);
  });

  it('hands back to the title theme on the map, the reports and the title', async () => {
    open('#/attack/sandwich', ACT1);
    expect(lastMusic()).toBe('contract');
    await go('#/bench');
    expect(lastMusic()).toBe('full');
    await go('#/sandbox');
    expect(lastMusic()).toBe('contract');
    await go('#/act/1');
    expect(lastMusic()).toBe('full');
    await go(`#/defend/${DEFEND_LEVELS[0].id}`);
    expect(lastMusic()).toBe('contract');
    await go('#/');
    expect(lastMusic()).toBe('full');
  });
});
