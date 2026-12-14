// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTRO_BEATS, INTRO_CHAPTERS, INTRO_HANDLER, INTRO_SIGN_OFF, RACE } from '../game/intro';
import { ATTACK_LEVELS } from '../levels';
import { App } from './App';
import * as sound from './sound';

/**
 * The power-on gate in front of the title, the music's cues from screen to
 * screen, and the intro: once for a new player, skippable, replayable.
 */

vi.mock('./sound', async (original) => {
  const real = await original<typeof import('./sound')>();
  return { ...real, unlockAudio: vi.fn(), setMusic: vi.fn(), setMusicVolume: vi.fn(), setContractMusic: vi.fn(), setContractIntensity: vi.fn() };
});

let reducedMotion = false;
let coarse = false;
let clock = 0;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = ((q: string) => ({
    matches: (reducedMotion && q.includes('prefers-reduced-motion')) || (coarse && q.includes('pointer: coarse')),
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
  reducedMotion = false;
  coarse = false;
  vi.mocked(sound.unlockAudio).mockClear();
  vi.mocked(sound.setMusic).mockClear();
  vi.mocked(sound.setMusicVolume).mockClear();
  // The intro ignores presses that come too close together. Every look at the clock here is a second later.
  clock = 100_000;
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 1000));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const has = (name: string | RegExp) => screen.queryByRole('button', { name }) !== null;
const click = (name: string | RegExp) => fireEvent.click(button(name));
/** The three-line button in the corner of the title, and one entry of the panel it opens. */
const menuButton = () => document.querySelector<HTMLElement>('.title-corner .menu-btn')!;
const fromMenu = (name: string | RegExp) => {
  fireEvent.click(menuButton());
  fireEvent.click(within(document.querySelector<HTMLElement>('dialog.game-menu')!).getByRole('button', { name }));
};
/** Escape asks whether to skip, and Enter on the question says yes. */
const skipWithEscape = () => {
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(document.querySelector('dialog.skip-prompt')).not.toBeNull();
  fireEvent.keyDown(document.activeElement ?? window, { key: 'Enter' });
};
const settings = () => JSON.parse(localStorage.getItem('hammer-time:settings:v1') ?? '{}');
const save = (key: 'settings' | 'progress', value: unknown) => localStorage.setItem(`hammer-time:${key}:v1`, JSON.stringify(value));
const title = () => document.querySelector('.title2')!;
const lastMusic = () => vi.mocked(sound.setMusic).mock.calls.at(-1)?.[0];
const CLEARED = { 'first-hammer': { completed: true, stars: 3 } };
const BUG = INTRO_CHAPTERS[0].beats;
const JOB = INTRO_CHAPTERS[1].beats;
/** Where the beat the player does sits in chapter 1. */
const HAMMER = BUG.findIndex((b) => b.interactive);
const line = () => document.querySelector('.intro-line')?.textContent ?? null;
const card = () => document.querySelector('.intro-card');
const where = () => document.querySelector('.intro-where')!.textContent;
const dots = () => document.querySelectorAll('.pips.now i.on').length;
const race = () => document.querySelector('.intro-prompt')?.getAttribute('data-race') ?? null;
const prompt = () => document.querySelector('.intro-prompt')?.textContent ?? '';

describe('power-on gate', () => {
  it('starts dark, with one thing to press and no sound', () => {
    render(<App />);
    expect(title().classList.contains('off')).toBe(true);
    expect(button(/Press any key/)).toBeTruthy();
    // The menu keeps its place but cannot be reached.
    expect(has(/^Play/)).toBe(false);
    expect(document.querySelector('.title-deck')!.hasAttribute('inert')).toBe(true);
    expect(sound.unlockAudio).not.toHaveBeenCalled();
    // The prompt holds the focus, so Enter and Space work on it as well as any other key.
    expect(document.activeElement).toBe(button(/Press any key/));
  });

  it('comes on at the first key: audio starts, the title is revealed, and Play takes the focus', async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    fireEvent.keyUp(window, { key: 'x' });
    expect(sound.unlockAudio).toHaveBeenCalled();
    expect(title().classList.contains('off')).toBe(false);
    expect(screen.queryByRole('button', { name: /Press any key/ })).toBeNull();
    expect(has(/^Play/)).toBe(true);
    expect(document.querySelector('.title-deck')!.hasAttribute('inert')).toBe(false);
    // The lamp, the logo and chip, the menu and the handler come on in that order.
    expect(title().classList.contains('ceremony')).toBe(true);
    await waitFor(() => expect(title().classList.contains('all-on')).toBe(true), { timeout: 3000 });
    await waitFor(() => expect(document.activeElement).toBe(button(/^Play/)), { timeout: 3000 });
  });

  it('comes on at a tap or a click as well', () => {
    render(<App />);
    fireEvent.pointerDown(window);
    expect(title().classList.contains('off')).toBe(false);
    cleanup();

    render(<App />);
    click(/Press any key/);
    expect(title().classList.contains('off')).toBe(false);
    expect(sound.unlockAudio).toHaveBeenCalled();
  });

  it('keeps the menu out of reach until the finger that switched the power on has lifted', async () => {
    render(<App />);
    fireEvent.pointerDown(window);
    expect(title().classList.contains('off')).toBe(false);
    // A tap ends in a click wherever the finger is. It must not land on Play.
    expect(document.querySelector('.title-deck')!.hasAttribute('inert')).toBe(true);
    expect(menuButton().hasAttribute('inert')).toBe(true);
    fireEvent.pointerUp(window);
    await waitFor(() => expect(document.querySelector('.title-deck')!.hasAttribute('inert')).toBe(false));
    expect(menuButton().hasAttribute('inert')).toBe(false);
  });

  it('does not hand a held key to Play', async () => {
    reducedMotion = true;
    render(<App />);
    fireEvent.keyDown(window, { key: 'Enter' });
    await waitFor(() => expect(title().classList.contains('all-on')).toBe(true));
    await new Promise((r) => setTimeout(r, 450));
    expect(document.activeElement).not.toBe(button(/^Play/));
    fireEvent.keyUp(window, { key: 'Enter' });
    expect(document.activeElement).toBe(button(/^Play/));
  });

  it('does not count a modifier held by itself, or a browser shortcut', () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'Shift' });
    fireEvent.keyDown(window, { key: 'r', metaKey: true });
    fireEvent.keyDown(window, { key: 'l', ctrlKey: true });
    expect(title().classList.contains('off')).toBe(true);
    expect(sound.unlockAudio).not.toHaveBeenCalled();
  });

  it('is skipped by a returning player with sound switched off', () => {
    save('settings', { muted: true });
    render(<App />);
    expect(title().classList.contains('off')).toBe(false);
    expect(title().classList.contains('ceremony')).toBe(false);
    expect(screen.queryByRole('button', { name: /Press any key/ })).toBeNull();
    expect(has(/^Play/)).toBe(true);
  });

  it('is not shown again in the same visit', async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'Enter' });
    await go('#/how-real');
    await go('#/');
    expect(title().classList.contains('off')).toBe(false);
    expect(title().classList.contains('ceremony')).toBe(false);
    expect(has(/^Play/)).toBe(true);
  });

  it('comes on at once when motion is reduced', async () => {
    reducedMotion = true;
    render(<App />);
    expect(title().classList.contains('off')).toBe(true);
    fireEvent.keyDown(window, { key: ' ' });
    await waitFor(() => expect(title().classList.contains('all-on')).toBe(true));
  });

  it('puts one line of context under the logo', () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    expect(screen.getByText('A puzzle game about a real hardware bug.')).toBeTruthy();
  });
});

describe('music from screen to screen', () => {
  it('plays the theme on the title, the map, the reports and the intro, and hands over to the contract music on a level', async () => {
    save('settings', { muted: true, tutorialDone: true });
    save('progress', Object.fromEntries(['first-hammer', 'sandwich', 'faster-refresh', 'lucky-streak', 'table-flood', 'half-double', 'the-wall'].map((id) => [id, { completed: true }])));
    render(<App />);
    expect(lastMusic()).toBe('full');
    await go('#/attack/sandwich');
    expect(lastMusic()).toBe('contract');
    await go('#/bench');
    expect(lastMusic()).toBe('full');
    await go('#/defend/hold-the-line');
    expect(lastMusic()).toBe('contract');
    await go('#/act/1');
    expect(lastMusic()).toBe('full');
    await go('#/sandbox');
    expect(lastMusic()).toBe('contract');
    await go('#/intro');
    expect(lastMusic()).toBe('full');
    // The mixer plays it only on request.
    await go('#/mixer');
    expect(lastMusic()).toBe('off');
  });

  it('has its own volume, next to the master volume and the hum, and remembers it', async () => {
    save('settings', { muted: true, tutorialDone: true });
    window.location.hash = '#/bench';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]);
    expect(screen.getByLabelText('Volume')).toBeTruthy();
    expect(screen.getByRole('switch', { name: /Bench hum/ })).toBeTruthy();
    const music = screen.getByLabelText('Music') as HTMLInputElement;
    expect(music.type).toBe('range');
    expect(music.value).toBe('0.7');
    fireEvent.change(music, { target: { value: '0.3' } });
    expect(settings().music).toBe(0.3);
    expect(sound.setMusicVolume).toHaveBeenLastCalledWith(0.3);
    cleanup();
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]);
    expect((screen.getByLabelText('Music') as HTMLInputElement).value).toBe('0.3');
  });

  it('has every theme layer on the mixer, with a way to hear the theme, the bed, and one layer alone', async () => {
    save('settings', { muted: true, tutorialDone: true });
    window.location.hash = '#/mixer';
    render(<App />);
    for (const layer of ['musicDrone', 'musicPad', 'musicMelody', 'musicTick']) {
      expect((screen.getByLabelText(`${layer} level`) as HTMLInputElement).type).toBe('range');
    }
    // Four layers of the title theme and six of the contract music.
    expect(screen.getAllByRole('button', { name: 'Solo' })).toHaveLength(10);
    // The two pieces start side by side, to be compared.
    const compare = document.querySelector('.mixer-compare')!;
    expect([...compare.querySelectorAll('.mixer-theme > button')].map((b) => b.textContent)).toEqual(['Play title theme', 'Play contract theme']);
    click('Play contract theme');
    expect(vi.mocked(sound.setContractMusic).mock.calls.at(-1)?.slice(0, 2)).toEqual(['attack', 'running']);
    expect(lastMusic()).toBe('contract');
    click('Play title theme');
    expect(lastMusic()).toBe('full');
    click('Play the page bed');
    expect(lastMusic()).toBe('bed');
    click('Stop');
    expect(lastMusic()).toBe('off');
    fireEvent.change(screen.getByLabelText('musicTick level'), { target: { value: '0.4' } });
    expect(settings().mix.musicTick).toBe(0.4);
    // The copyable table carries the music layers too.
    expect(document.querySelector('.mixer-code')!.textContent).toContain('musicTick: 0.4');
  });
});

describe('the intro', () => {
  async function playFromTitle() {
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    click(/^Play/);
    await follow();
  }
  /** Open the intro with the sound off, so there is no power-on gate in the way. */
  function open(hash = '#/intro', saved: Record<string, unknown> = {}) {
    save('settings', { muted: true, ...saved });
    window.location.hash = hash;
    render(<App />);
  }
  /** Open the intro on the beat the player does. From there the clock only moves when the test moves it. */
  function openAtTheRace() {
    open();
    for (let i = 0; i < HAMMER; i++) click(/^Next/);
    expect(line()).toBe(BUG[HAMMER - 1].text);
    vi.mocked(performance.now).mockImplementation(() => clock);
    clock += 5000;
    click(/^Next/);
    expect(line()).toBe(BUG[HAMMER].text);
  }
  const space = (after = 100) => {
    clock += after;
    fireEvent.keyDown(window, { key: ' ' });
  };
  const tap = (after = 100) => {
    clock += after;
    const canvas = document.querySelector('.intro-stage canvas')!;
    fireEvent.pointerDown(canvas);
    fireEvent.click(canvas);
  };

  it('plays after the first press of Play: a title card, the bug in seven beats, a title card, the job in four, then the tutorial', async () => {
    await playFromTitle();
    expect(window.location.hash).toBe('#/intro');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('What is Rowhammer?');
    expect(card()!.textContent).toContain('Chapter 1');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('The bug');
    expect(card()!.textContent).toContain(INTRO_CHAPTERS[0].lead);
    expect(where()).toBe('Chapter 1');
    expect(document.querySelectorAll('.pips')).toHaveLength(2);
    expect(dots()).toBe(0);

    for (let i = 0; i < BUG.length; i++) {
      click(/^Next/);
      expect(card()).toBeNull();
      expect(line()).toBe(BUG[i].text);
      expect(where()).toBe(`${i + 1} / 7`);
      expect(dots()).toBe(i + 1);
      // Every beat has a picture, and words for anyone who cannot see it.
      expect(document.querySelector('.intro-stage canvas')!.getAttribute('aria-hidden')).toBe('true');
      expect(document.querySelector('.intro-words')!.textContent).toContain(BUG[i].picture);
      // The bug is told by nobody in particular.
      expect(document.querySelector('.intercom')).toBeNull();
    }
    expect(document.querySelector('.intro-top .dymo')!.textContent).toBe('Chapter 1: The bug');

    click(/^Next/);
    expect(card()!.textContent).toContain('Chapter 2');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('The job');
    expect(where()).toBe('Chapter 2');
    // Chapter 1 stays filled in behind it.
    expect(document.querySelectorAll('.pips')[0].querySelectorAll('i.on')).toHaveLength(7);
    expect(document.querySelector('.pips.now b')!.textContent).toBe('2');

    for (let i = 0; i < JOB.length - 1; i++) {
      click(/^Next/);
      expect(line()).toBe(JOB[i].text);
      expect(where()).toBe(`${i + 1} / 4`);
      expect(document.querySelector('.intercom')).toBeNull();
    }
    // Only the last beat is the handler's.
    click(/^Next/);
    const handler = screen.getByRole('region', { name: 'Handler PARITY' });
    for (const said of [...INTRO_HANDLER, INTRO_SIGN_OFF.first]) expect(handler.textContent).toContain(said);
    expect(where()).toBe('4 / 4');
    expect(has(/^Next/)).toBe(false);

    click(/^Start contract 01/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(screen.getByText('This is the chip.')).toBeTruthy();
    expect(settings().introSeen).toBe(true);
  });

  it('holds a title card for a moment and then moves on by itself, and only a title card', () => {
    open();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    cleanup();
    render(<App />);
    expect(card()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(2000));
    expect(card()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1000));
    expect(card()).toBeNull();
    expect(line()).toBe(BUG[0].text);
    act(() => void vi.advanceTimersByTime(20_000));
    expect(line()).toBe(BUG[0].text);
  });

  it('plays once: the next press of Play goes straight to the tutorial', async () => {
    await playFromTitle();
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    await go('#/');
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(document.querySelector('.coach')).not.toBeNull();
    // A later visit remembers.
    cleanup();
    window.location.hash = '';
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
  });

  it('counts as shown from the press of Play: leaving half way does not earn a second showing', async () => {
    await playFromTitle();
    expect(settings().introSeen).toBe(true);
    click(/^Next/);
    click(/^Next/);
    expect(line()).toBe(BUG[1].text);
    // Back to the title by hand, as the browser's back button does.
    await go('#/');
    expect(document.querySelector('.intro')).toBeNull();
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    // The tutorial is still owed. The story is not.
    expect(document.querySelector('.coach')).not.toBeNull();
    // Forward again into the story is a replay now: it ends where it was opened, not in the contract.
    await go('#/');
    await go('#/intro');
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/');
  });

  it('never plays on Continue, on opening a contract, or on coming back to the title', async () => {
    save('progress', CLEARED);
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    expect(has(/^Play/)).toBe(false);
    click(/^Continue/);
    await follow();
    expect(window.location.hash).toBe('#/attack/sandwich');
    expect(document.querySelector('.intro')).toBeNull();
    for (const hash of ['#/bench', '#/attack/first-hammer', '#/attack/sandwich', '#/']) {
      await go(hash);
      expect(window.location.hash).toBe(hash);
      expect(document.querySelector('.intro')).toBeNull();
    }
    click(/^Continue/);
    await follow();
    expect(window.location.hash).toBe('#/attack/sandwich');
    expect(settings().introSeen).toBeUndefined();

    // A new player who opens a contract by its address is not shown it there either.
    cleanup();
    localStorage.clear();
    save('settings', { muted: true });
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
    expect(document.querySelector('.intro')).toBeNull();
    expect(screen.getByText('This is the chip.')).toBeTruthy();
  });

  it('plays once more after progress is reset, and then never again', async () => {
    save('progress', CLEARED);
    save('settings', { muted: true, introSeen: true, tutorialDone: true });
    window.location.hash = '#/bench';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]);
    click('Reset progress');
    click('Erase progress');
    await follow();
    expect(window.location.hash).toBe('#/');
    expect(settings().introSeen).toBeUndefined();
    // A new player again.
    expect(has(/^Continue/)).toBe(false);
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/intro');
    expect(document.querySelectorAll('.pips')).toHaveLength(2);
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    await go('#/');
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
  });

  it('can be skipped at any point, with the button or with Escape and then Enter', async () => {
    await playFromTitle();
    const steps = 2 + INTRO_BEATS.length;
    for (let i = 0; i < steps; i++) {
      expect(has(/^Skip intro/), `step ${i + 1}`).toBe(true);
      if (i < steps - 1) click(/^Next/);
    }
    click('Back');
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(screen.getByText('This is the chip.')).toBeTruthy();
    expect(settings().introSeen).toBe(true);

    // From the first title card, and from the middle of the hammering.
    for (const presses of [0, HAMMER + 1]) {
      cleanup();
      localStorage.clear();
      window.location.hash = '';
      await playFromTitle();
      for (let i = 0; i < presses; i++) click(/^Next/);
      if (presses) fireEvent.keyDown(window, { key: ' ' });
      skipWithEscape();
      await follow();
      expect(window.location.hash).toBe('#/attack/first-hammer');
      expect(settings().introSeen).toBe(true);
      // Skipping the intro is not skipping the tutorial.
      expect(document.querySelector('.coach')).not.toBeNull();
    }
  });

  it('advances with Enter, Space, a click or a tap on the page, and steps back over a title card', async () => {
    await playFromTitle();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(line()).toBe(BUG[0].text);
    // There is nothing behind the first beat but its title card.
    expect((button('Back') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(line()).toBe(BUG[0].text);
    fireEvent.keyDown(window, { key: ' ' });
    expect(line()).toBe(BUG[1].text);
    fireEvent.click(document.querySelector('.intro-stage canvas')!);
    expect(line()).toBe(BUG[2].text);
    click('Back');
    expect(line()).toBe(BUG[1].text);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(line()).toBe(BUG[0].text);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(line()).toBe(BUG[1].text);

    // Back from the first beat of chapter 2 is the last beat of chapter 1, not the card between them.
    for (let i = 1; i < BUG.length; i++) click(/^Next/);
    expect(card()).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(line()).toBe(JOB[0].text);
    click('Back');
    expect(line()).toBe(BUG[BUG.length - 1].text);
  });

  it('does not run away under a held key or a double press', async () => {
    await playFromTitle();
    for (let i = 0; i < 6; i++) fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(card()).not.toBeNull();
    // Two presses in the same instant are one.
    vi.mocked(performance.now).mockImplementation(() => clock);
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: 'Enter' });
    click(/^Next/);
    expect(line()).toBe(BUG[0].text);
    // Enter on the focused Next button is the button's own press, not a second one from the page.
    clock += 5000;
    button(/^Next/).focus();
    fireEvent.keyDown(button(/^Next/), { key: 'Enter' });
    expect(line()).toBe(BUG[0].text);
  });

  describe('the beat the player does', () => {
    it('is a race against the refresh: lost when slow, won when fast', async () => {
      openAtTheRace();
      expect(race()).toBe('ready');
      expect(prompt()).toContain('Press Space fast to open row 02');
      // A held key is one press. It does not hammer.
      for (let i = 0; i < 20; i++) fireEvent.keyDown(window, { key: ' ', repeat: true });
      expect(race()).toBe('ready');

      // Three unhurried presses, and then nothing.
      for (let i = 0; i < 3; i++) space(400);
      expect(race()).toBe('hammering');
      expect(prompt()).toContain('before the refresh');
      // The refresh comes round by itself and fills the cell back up.
      clock += RACE.window * 1000;
      await waitFor(() => expect(race()).toBe('beaten'));
      expect(prompt()).toContain('The refresh got there first');
      expect(line()).toBe(BUG[HAMMER].text);

      // Fast enough this time. Space, Enter, a click and a tap all open the row.
      const need = RACE.need - RACE.ease;
      for (let i = 0; i < need - 1; i++) {
        if (i % 3 === 0) space();
        else if (i % 3 === 1) tap();
        else {
          clock += 100;
          fireEvent.keyDown(window, { key: 'Enter' });
        }
      }
      expect(race()).toBe('hammering');
      space();
      expect(race()).toBe('flipped');
      expect(prompt()).toBe('Flipped. A 1 became a 0, and you never touched that cell.');

      // The presses right behind the one that flipped it do not skip what it caused.
      space();
      tap();
      expect(line()).toBe(BUG[HAMMER].text);
      expect(race()).toBe('flipped');
      // After a moment, the same press moves on.
      space(1500);
      expect(line()).toBe(BUG[HAMMER + 1].text);
      expect(race()).toBeNull();
    });

    it('hammers on Space even with the focus on Next, where a click to get here leaves it', () => {
      openAtTheRace();
      // The player clicked Next to reach this beat, so that button has the focus. Then the prompt says: press Space.
      const next = button(/^Next/);
      next.focus();
      const pressOnNext = (after = 150) => {
        clock += after;
        // Both halves of the press are swallowed, so the button never clicks itself.
        expect(fireEvent.keyDown(next, { key: ' ' })).toBe(false);
        expect(fireEvent.keyUp(next, { key: ' ' })).toBe(false);
      };
      for (let i = 0; i < RACE.need - 1; i++) pressOnNext();
      expect(line()).toBe(BUG[HAMMER].text);
      expect(race()).toBe('hammering');
      pressOnNext();
      expect(race()).toBe('flipped');
      // The presses right behind the flip are still the hammering's.
      pressOnNext(100);
      expect(line()).toBe(BUG[HAMMER].text);
      // After that, Space on the button is the button's own again.
      clock += 2000;
      expect(fireEvent.keyDown(next, { key: ' ' })).toBe(true);
      expect(fireEvent.keyUp(next, { key: ' ' })).toBe(true);
    });

    it('is won in one window by a player who is fast from the start', () => {
      openAtTheRace();
      for (let i = 0; i < RACE.need - 1; i++) space(150);
      expect(race()).toBe('hammering');
      space(150);
      expect(race()).toBe('flipped');
    });

    it('gets easier each time the refresh wins, down to a press a second', () => {
      openAtTheRace();
      let presses = 0;
      // One press a second is too slow at first, and is enough in the end.
      while (race() !== 'flipped' && presses < 60) {
        space(1000);
        presses++;
      }
      expect(race()).toBe('flipped');
      expect(presses).toBeGreaterThan(RACE.window * 3);
      expect(presses).toBeLessThan(40);
    });

    it('never traps anyone: Next and the right arrow move on without it, and coming back starts it again', () => {
      openAtTheRace();
      space();
      space();
      clock += 1000;
      click(/^Next/);
      expect(line()).toBe(BUG[HAMMER + 1].text);
      clock += 1000;
      click('Back');
      expect(race()).toBe('ready');
      clock += 1000;
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(line()).toBe(BUG[HAMMER + 1].text);
    });

    it('asks for taps on a phone, and counts every one', () => {
      coarse = true;
      openAtTheRace();
      expect(prompt()).toContain('Tap fast to open row 02');
      for (let i = 0; i < RACE.need; i++) tap();
      expect(race()).toBe('flipped');
    });
  });

  it('never plays unasked for a player with saved progress, who can still replay chapter 1 from the menu', async () => {
    save('progress', CLEARED);
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    click(/^Continue/);
    await follow();
    expect(window.location.hash).toBe('#/attack/sandwich');
    expect(settings().introSeen).toBeUndefined();

    await go('#/');
    // The replays are in the menu, and nowhere on the title itself.
    expect(has(/^What is Rowhammer\?/)).toBe(false);
    expect(has(/^The story so far/)).toBe(false);
    fromMenu(/^What is Rowhammer\?/);
    await follow();
    expect(window.location.hash).toBe('#/intro/bug');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('What is Rowhammer?');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('The bug');
    // Chapter 1 only.
    expect(document.querySelectorAll('.pips')).toHaveLength(1);
    for (let i = 0; i < BUG.length; i++) click(/^Next/);
    expect(line()).toBe(BUG[BUG.length - 1].text);
    // A replay ends where it began, not in a tutorial this player finished long ago.
    expect(has(/^Next/)).toBe(false);
    expect(has(/^Start contract 01/)).toBe(false);
    click(/^Done/);
    await follow();
    expect(window.location.hash).toBe('#/');
    expect(has(/^Continue/)).toBe(true);
    expect(document.querySelector('dialog.game-menu')).toBeNull();
  });

  it('replays chapter 2 from the menu as "The story so far", with the handler signing off for where the player is', async () => {
    save('progress', CLEARED);
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    fromMenu(/^The story so far/);
    await follow();
    expect(window.location.hash).toBe('#/intro/job');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The story so far');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('The job');
    expect(document.querySelectorAll('.pips')).toHaveLength(1);
    for (let i = 0; i < JOB.length; i++) {
      click(/^Next/);
      if (i < JOB.length - 1) expect(line()).toBe(JOB[i].text);
    }
    const handler = screen.getByRole('region', { name: 'Handler PARITY' });
    expect(handler.textContent).toContain(INTRO_HANDLER[0]);
    expect(handler.textContent).toContain(INTRO_SIGN_OFF.replay);
    expect(handler.textContent).not.toContain(INTRO_SIGN_OFF.first);
    click(/^Done/);
    await follow();
    expect(window.location.hash).toBe('#/');

    // Once The Wall is settled, the story has moved on, and the replay says so.
    cleanup();
    save('progress', Object.fromEntries(ATTACK_LEVELS.map((l) => [l.id, { completed: true, stars: 1 }])));
    open('#/intro/job');
    for (let i = 0; i < JOB.length; i++) click(/^Next/);
    expect(screen.getByRole('region', { name: 'Handler PARITY' }).textContent).toContain(INTRO_SIGN_OFF.afterTheWall);
  });

  it('does not count a replayed chapter as the intro: a new player who looks first still gets all of it', async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    fromMenu(/^What is Rowhammer\?/);
    await follow();
    expect(window.location.hash).toBe('#/intro/bug');
    skipWithEscape();
    await follow();
    expect(window.location.hash).toBe('#/');
    expect(settings().introSeen).toBeUndefined();
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/intro');
    expect(document.querySelectorAll('.pips')).toHaveLength(2);
  });

  it('ends a replay where it began even for a player still in the tutorial', async () => {
    await playFromTitle();
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    await go('#/');
    fromMenu(/^The story so far/);
    await follow();
    expect(window.location.hash).toBe('#/intro/job');
    for (let i = 0; i < JOB.length; i++) click(/^Next/);
    expect(has(/^Start contract 01/)).toBe(false);
    expect(has(/^Done/)).toBe(true);
    skipWithEscape();
    await follow();
    expect(window.location.hash).toBe('#/');
  });

  it('does not play unasked once the tutorial has been finished or skipped', async () => {
    save('settings', { tutorialDone: true });
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    click(/^Play/);
    await follow();
    // Straight to the first contract, with nobody pointing at things.
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(document.querySelector('.intro')).toBeNull();
    expect(document.querySelector('.coach')).toBeNull();
  });

  it('has both chapters in the Field Manual, and comes back to it', async () => {
    save('progress', CLEARED);
    open('#/manual', { tutorialDone: true });
    expect(screen.getByRole('link', { name: 'What is Rowhammer?' }).getAttribute('href')).toBe('#/intro/bug');
    expect(screen.getByRole('link', { name: 'The story so far' }).getAttribute('href')).toBe('#/intro/job');
    for (const [hash, heading] of [
      ['#/intro/bug', 'The bug'],
      ['#/intro/job', 'The job'],
    ]) {
      await go(hash);
      expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(heading);
      click(/^Skip intro/);
      await follow();
      expect(window.location.hash).toBe('#/manual');
      expect(screen.getByRole('link', { name: 'The story so far' })).toBeTruthy();
    }

    // The manual opened over a contract has the same links.
    await go('#/attack/sandwich');
    click('Manual');
    const links = [...document.querySelectorAll('dialog.manual-dialog a[data-intro-link]')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['#/intro/bug', '#/intro/job']);
  });

  describe('with motion reduced', () => {
    it('shows the same words over stills, and a title card waits to be dismissed', () => {
      reducedMotion = true;
      open();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      cleanup();
      render(<App />);
      act(() => void vi.advanceTimersByTime(20_000));
      expect(card()!.textContent).toContain('The bug');
      vi.useRealTimers();

      for (const beat of BUG) {
        click(/^Next/);
        expect(line()).toBe(beat.text);
        expect(document.querySelector('.intro-stage canvas')).not.toBeNull();
      }
      click(/^Next/);
      expect(card()!.textContent).toContain('The job');
      for (const beat of JOB.slice(0, -1)) {
        click(/^Next/);
        expect(line()).toBe(beat.text);
      }
      click(/^Next/);
      const handler = screen.getByRole('region', { name: 'Handler PARITY' });
      for (const said of INTRO_HANDLER) expect(handler.textContent).toContain(said);
    });

    it('still lets the player hammer, with a key or a tap', async () => {
      reducedMotion = true;
      openAtTheRace();
      expect(race()).toBe('ready');
      space(300);
      tap(300);
      expect(race()).toBe('hammering');
      clock += RACE.window * 1000;
      await waitFor(() => expect(race()).toBe('beaten'));
      for (let i = 0; i < RACE.need - RACE.ease; i++) (i % 2 ? tap : space)();
      expect(race()).toBe('flipped');
      space(1500);
      expect(line()).toBe(BUG[HAMMER + 1].text);
    });
  });
});

describe('how real is this?', () => {
  it('backs the intro with its sources', async () => {
    save('settings', { muted: true });
    window.location.hash = '#/how-real';
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Is the bug real?' })).toBeTruthy();
    const page = document.querySelector('.prose')!.textContent!;
    expect(page).toContain('110 of the 129');
    expect(page).toContain('Exploiting the DRAM rowhammer bug to gain kernel privileges');
    expect(page).toContain('Project Zero, March 2015');
    expect(page).toContain('TRRespass');
    expect(page).toContain('all 15 DDR5 modules');
  });
});
