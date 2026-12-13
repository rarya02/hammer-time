// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTRO_BEATS, INTRO_HANDLER } from '../game/intro';
import { App } from './App';
import * as sound from './sound';

/**
 * The power-on gate in front of the title, the music's cues from screen to
 * screen, and the intro: once for a new player, skippable, replayable.
 */

vi.mock('./sound', async (original) => {
  const real = await original<typeof import('./sound')>();
  return { ...real, unlockAudio: vi.fn(), setMusic: vi.fn(), setMusicVolume: vi.fn() };
});

let reducedMotion = false;
let clock = 0;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = ((q: string) => ({
    matches: reducedMotion && q.includes('prefers-reduced-motion'),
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
  vi.mocked(sound.unlockAudio).mockClear();
  vi.mocked(sound.setMusic).mockClear();
  vi.mocked(sound.setMusicVolume).mockClear();
  // The intro ignores presses that come too close together. Every look at the clock here is a second later.
  clock = 100_000;
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 1000));
});

afterEach(() => {
  cleanup();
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
const settings = () => JSON.parse(localStorage.getItem('hammer-time:settings:v1') ?? '{}');
const save = (key: 'settings' | 'progress', value: unknown) => localStorage.setItem(`hammer-time:${key}:v1`, JSON.stringify(value));
const title = () => document.querySelector('.title2')!;
const lastMusic = () => vi.mocked(sound.setMusic).mock.calls.at(-1)?.[0];
const CLEARED = { 'first-hammer': { completed: true, stars: 3 } };
const beatText = (i: number) => INTRO_BEATS[i].text;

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
    expect(document.querySelector('.menu-links')!.hasAttribute('inert')).toBe(true);
    fireEvent.pointerUp(window);
    await waitFor(() => expect(document.querySelector('.title-deck')!.hasAttribute('inert')).toBe(false));
    expect(document.querySelector('.menu-links')!.hasAttribute('inert')).toBe(false);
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
  it('plays in full on the title, the map, the reports and the intro, and drops to a bed on a level', async () => {
    save('settings', { muted: true, tutorialDone: true });
    save('progress', Object.fromEntries(['first-hammer', 'sandwich', 'faster-refresh', 'lucky-streak', 'table-flood', 'half-double', 'the-wall'].map((id) => [id, { completed: true }])));
    render(<App />);
    expect(lastMusic()).toBe('full');
    await go('#/attack/sandwich');
    expect(lastMusic()).toBe('bed');
    await go('#/bench');
    expect(lastMusic()).toBe('full');
    await go('#/defend/hold-the-line');
    expect(lastMusic()).toBe('bed');
    await go('#/act/1');
    expect(lastMusic()).toBe('full');
    await go('#/sandbox');
    expect(lastMusic()).toBe('bed');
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
    expect((screen.getByLabelText('Music') as HTMLInputElement).value).toBe('0.3');
  });

  it('has every layer on the mixer, with a way to hear the theme, the bed, and one layer alone', async () => {
    save('settings', { muted: true, tutorialDone: true });
    window.location.hash = '#/mixer';
    render(<App />);
    for (const layer of ['musicDrone', 'musicPad', 'musicMelody', 'musicTick']) {
      expect((screen.getByLabelText(`${layer} level`) as HTMLInputElement).type).toBe('range');
    }
    expect(screen.getAllByRole('button', { name: 'Solo' })).toHaveLength(4);
    click('Play the theme');
    expect(lastMusic()).toBe('full');
    click('Play the level bed');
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

  it('plays after the first press of Play, five beats, and hands over to PARITY and the tutorial', async () => {
    await playFromTitle();
    expect(window.location.hash).toBe('#/intro');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('What is Rowhammer?');
    expect(screen.getByText(beatText(0))).toBeTruthy();
    // Every beat has a picture, and words for anyone who cannot see it.
    expect(document.querySelector('.intro-stage canvas')!.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector('.intro-words')!.textContent).toContain(INTRO_BEATS[0].picture);

    for (let i = 1; i <= 3; i++) {
      click(/^Next/);
      expect(screen.getByText(beatText(i))).toBeTruthy();
      expect(screen.queryByText(beatText(i - 1))).toBeNull();
      expect(document.querySelector('.intro-count')!.textContent).toContain(`${i + 1} / 5`);
    }
    // The narrator has not mentioned the handler. Only the last beat is PARITY's.
    expect(document.querySelector('.intercom')).toBeNull();
    click(/^Next/);
    const handler = screen.getByRole('region', { name: 'Handler PARITY' });
    for (const line of INTRO_HANDLER) expect(handler.textContent).toContain(line);
    expect(has(/^Next/)).toBe(false);

    click(/^Start contract 01/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(screen.getByText('This is the chip.')).toBeTruthy();
    expect(settings().introSeen).toBe(true);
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

  it('can be skipped from any beat, with the button or with Escape', async () => {
    await playFromTitle();
    for (let i = 0; i < INTRO_BEATS.length; i++) {
      expect(has(/^Skip intro/), `beat ${i + 1}`).toBe(true);
      if (i < INTRO_BEATS.length - 1) click(/^Next/);
    }
    click('Back');
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(screen.getByText('This is the chip.')).toBeTruthy();
    expect(settings().introSeen).toBe(true);

    cleanup();
    localStorage.clear();
    window.location.hash = '#/intro';
    render(<App />);
    fireEvent.keyDown(window, { key: 'Escape' });
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(settings().introSeen).toBe(true);
    // Skipping the intro is not skipping the tutorial.
    expect(document.querySelector('.coach')).not.toBeNull();
  });

  it('advances with Enter, Space, a click or a tap on the page, and steps back', async () => {
    await playFromTitle();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByText(beatText(1))).toBeTruthy();
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByText(beatText(2))).toBeTruthy();
    fireEvent.click(document.querySelector('.intro-stage canvas')!);
    expect(screen.getByText(beatText(3))).toBeTruthy();
    click('Back');
    expect(screen.getByText(beatText(2))).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText(beatText(1))).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText(beatText(2))).toBeTruthy();
  });

  it('does not run away under a held key or a double press', async () => {
    await playFromTitle();
    for (let i = 0; i < 6; i++) fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(screen.getByText(beatText(0))).toBeTruthy();
    // Two presses in the same instant are one.
    vi.mocked(performance.now).mockImplementation(() => clock);
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: 'Enter' });
    click(/^Next/);
    expect(screen.getByText(beatText(1))).toBeTruthy();
    // Enter on the focused Next button is the button's own press, not a second one from the page.
    clock += 5000;
    button(/^Next/).focus();
    fireEvent.keyDown(button(/^Next/), { key: 'Enter' });
    expect(screen.getByText(beatText(1))).toBeTruthy();
  });

  it('never plays unasked for a player with saved progress, who can still replay it from the title', async () => {
    save('progress', CLEARED);
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/bench');
    expect(settings().introSeen).toBeUndefined();

    await go('#/');
    click(/^What is Rowhammer\?/);
    await follow();
    expect(window.location.hash).toBe('#/intro');
    expect(screen.getByText(beatText(0))).toBeTruthy();
    for (let i = 0; i < 4; i++) click(/^Next/);
    // A replay ends where it began, not in a tutorial this player finished long ago.
    expect(has(/^Start contract 01/)).toBe(false);
    click(/^Done/);
    await follow();
    expect(window.location.hash).toBe('#/');
    expect(has(/^Play/)).toBe(true);
  });

  it('ends a replay where it began even for a player still in the tutorial', async () => {
    await playFromTitle();
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/attack/first-hammer');
    await go('#/');
    click(/^What is Rowhammer\?/);
    await follow();
    expect(window.location.hash).toBe('#/intro');
    for (let i = 0; i < 4; i++) click(/^Next/);
    expect(has(/^Start contract 01/)).toBe(false);
    fireEvent.keyDown(window, { key: 'Escape' });
    await follow();
    expect(window.location.hash).toBe('#/');
  });

  it('does not play unasked once the tutorial has been finished or skipped', async () => {
    save('settings', { tutorialDone: true });
    render(<App />);
    fireEvent.keyDown(window, { key: 'x' });
    click(/^Play/);
    await follow();
    expect(window.location.hash).toBe('#/bench');
  });

  it('can be replayed from the Field Manual, and comes back to it', async () => {
    save('settings', { muted: true, tutorialDone: true });
    save('progress', CLEARED);
    window.location.hash = '#/manual';
    render(<App />);
    const link = screen.getByRole('link', { name: 'What is Rowhammer?' });
    expect(link.getAttribute('href')).toBe('#/intro');
    await go('#/intro');
    expect(screen.getByText(beatText(0))).toBeTruthy();
    click(/^Skip intro/);
    await follow();
    expect(window.location.hash).toBe('#/manual');
    expect(screen.getByRole('link', { name: 'What is Rowhammer?' })).toBeTruthy();

    // The manual opened over a level has the same link.
    await go('#/attack/sandwich');
    click('Manual');
    expect(document.querySelector('dialog.manual-dialog a[data-intro-link]')!.getAttribute('href')).toBe('#/intro');
  });

  it('shows the same words over stills when motion is reduced', async () => {
    reducedMotion = true;
    save('settings', { muted: true });
    window.location.hash = '#/intro';
    render(<App />);
    for (let i = 0; i < 4; i++) {
      expect(screen.getByText(beatText(i))).toBeTruthy();
      expect(document.querySelector('.intro-stage canvas')).not.toBeNull();
      click(/^Next/);
    }
    const handler = screen.getByRole('region', { name: 'Handler PARITY' });
    for (const line of INTRO_HANDLER) expect(handler.textContent).toContain(line);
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
