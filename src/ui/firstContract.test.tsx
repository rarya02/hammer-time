// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { App } from './App';

/**
 * The title screen and the guided first contract. The canvas is stubbed and
 * animation frames are driven by hand, so a whole run plays out instantly
 * and deterministically.
 */

const frames = new Map<number, FrameRequestCallback>();
let frameId = 0;
let clock = 0;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = (() => {}) as never;
  // Give the grid a width and a canvas that accepts any drawing call, so the frame loop runs.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 640 });
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, k) => (k in t ? t[k] : () => gradient),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  window.requestAnimationFrame = (cb) => {
    frames.set(++frameId, cb);
    return frameId;
  };
  window.cancelAnimationFrame = (id) => void frames.delete(id);
});

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
  frames.clear();
  clock = performance.now() + 1000;
});

afterEach(() => cleanup());

/** Advance the game by n frames of 100 ms each (1.2 ticks per frame at the default speed). */
async function runFrames(n: number) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      clock += 100;
      const batch = [...frames.values()];
      frames.clear();
      for (const cb of batch) cb(clock);
    });
  }
}

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

/** The title waits, dark, for the first key of a visit. Every title test starts by pressing one. */
function powerOn() {
  fireEvent.keyDown(window, { key: 'k' });
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const has = (name: string | RegExp) => screen.queryByRole('button', { name }) !== null;
const click = (name: string | RegExp) => fireEvent.click(button(name));
const coach = () => document.querySelector('.coach');
const settings = () => JSON.parse(localStorage.getItem('hammer-time:settings:v1') ?? '{}');
const progress = () => JSON.parse(localStorage.getItem('hammer-time:progress:v1') ?? '{}');

describe('title screen', () => {
  /** Everything that is not the one button is behind the three-line button. */
  const openMenu = () => fireEvent.click(document.querySelector('.title-corner .menu-btn')!);
  const menu = () => document.querySelector<HTMLElement>('dialog.game-menu');

  it('shows the logo, the pitch and one button over an attract mode that asks nothing of the player', () => {
    render(<App />);
    powerOn();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hammer Time');
    expect(screen.getByText('Flip one bit you are never allowed to touch.')).toBeTruthy();
    expect(screen.getByText('A puzzle game about a real hardware bug.')).toBeTruthy();
    // One button in the panel, and nothing else: no second key, no switch, no links under it.
    const deck = document.querySelector('.title-deck')!;
    expect(deck.querySelectorAll('button, a, [role="switch"]')).toHaveLength(1);
    expect(deck.querySelector('button')!.textContent).toMatch(/^Play/);
    expect(document.querySelector('.menu-links')).toBeNull();
    expect(document.querySelector('.title2-main')!.querySelectorAll('a')).toHaveLength(0);
    expect(has(/^How to play/)).toBe(false);
    expect(screen.queryByRole('switch', { name: /Sound/ })).toBeNull();
    // The chip behind the logo and the logo itself are decoration: hidden from assistive tech, no row keys.
    const attract = document.querySelector('.attract')!;
    expect(attract.getAttribute('aria-hidden')).toBe('true');
    expect(attract.querySelector('canvas')).not.toBeNull();
    expect(attract.querySelector('button')).toBeNull();
    expect(document.querySelector('canvas.logo-canvas')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps everything else behind the three-line button, in one panel', () => {
    render(<App />);
    powerOn();
    expect(menu()).toBeNull();
    const corner = document.querySelector<HTMLElement>('.title-corner .menu-btn')!;
    expect(corner.getAttribute('aria-haspopup')).toBe('dialog');
    expect(corner.textContent).toBe('Menu');
    openMenu();
    const inMenu = within(menu()!);
    expect(inMenu.getByRole('heading', { name: 'Menu' })).toBeTruthy();
    const items = [...menu()!.querySelectorAll('.menu-keys > *')].map((el) => el.firstChild!.textContent!.trim());
    expect(items).toEqual(['Campaign map', 'How to play', 'What is Rowhammer?', 'The story so far', 'Settings', 'How real is this?', 'Source']);
    expect(inMenu.getByRole('link', { name: /^How real is this\?/ }).getAttribute('href')).toBe('#/how-real');
    expect(inMenu.getByRole('link', { name: /^Source/ }).getAttribute('href')).toBe('https://github.com/rarya02/hammer-time');
    expect(inMenu.getByRole('switch', { name: /Sound/ })).toBeTruthy();
    // Escape closes it, and so does its own key.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menu()).toBeNull();
    openMenu();
    fireEvent.click(within(menu()!).getByRole('button', { name: /^Close/ }));
    expect(menu()).toBeNull();
  });

  it('goes to the campaign map from the menu', async () => {
    render(<App />);
    powerOn();
    openMenu();
    fireEvent.click(within(menu()!).getByRole('button', { name: /^Campaign map/ }));
    expect(window.location.hash).toBe('#/bench');
    await go(window.location.hash);
    expect(menu()).toBeNull();
    expect(screen.getByText(/of 27 stars/)).toBeTruthy();
  });

  it('says where the fiction ends, on a label of its own', () => {
    render(<App />);
    powerOn();
    expect(document.querySelector('.title2-foot .fine-print')!.textContent).toBe('Corvane Memory Systems is fictional. The bug is not.');
  });

  it('runs the attract attack by itself and starts over after the flip', async () => {
    render(<App />);
    powerOn();
    // Nothing has been pressed. Give it time to start, flip the bit, and reset.
    await act(async () => void (await new Promise((r) => setTimeout(r, 1300))));
    await runFrames(50);
    expect(progress()['first-hammer']).toBeUndefined();
    expect(localStorage.getItem('hammer-time:progress:v1')).toBeNull();
  });

  it('says Play to a new player, and sends one who has been shown the story straight into the guided first contract', async () => {
    localStorage.setItem('hammer-time:settings:v1', JSON.stringify({ introSeen: true }));
    render(<App />);
    powerOn();
    expect(has(/^Continue/)).toBe(false);
    expect(button(/^Play/).textContent).toContain('Contract 01 / TALC');
    click(/^Play/);
    await go(window.location.hash);
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(screen.getByText('This is the chip.')).toBeTruthy();
  });

  it('says Continue to a returning player, with the next open contract under it', async () => {
    localStorage.setItem('hammer-time:progress:v1', JSON.stringify({ 'first-hammer': { completed: true } }));
    render(<App />);
    powerOn();
    expect(has(/^Play/)).toBe(false);
    expect(button(/^Continue/).textContent).toContain('Contract 02 / GYPSUM');
    click(/^Continue/);
    await go(window.location.hash);
    expect(window.location.hash).toBe('#/attack/sandwich');
    // A save from before the tutorial existed is not sent back to it.
    await go('#/attack/first-hammer');
    expect(coach()).toBeNull();
  });

  it('sends a player who has closed everything to the map', async () => {
    const all = Object.fromEntries([...ATTACK_LEVELS, ...DEFEND_LEVELS].map((l) => [l.id, { completed: true }]));
    localStorage.setItem('hammer-time:progress:v1', JSON.stringify(all));
    render(<App />);
    powerOn();
    expect(button(/^Continue/).textContent).toContain('all contracts closed');
    click(/^Continue/);
    expect(window.location.hash).toBe('#/bench');
  });

  it('remembers the sound switch in the menu', () => {
    const view = render(<App />);
    powerOn();
    openMenu();
    const toggle = () => screen.getByRole('switch', { name: /Sound/ });
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(settings().muted).toBe(true);
    view.unmount();
    render(<App />);
    openMenu();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('offers the tutorial again from How to play, in the menu', async () => {
    localStorage.setItem('hammer-time:progress:v1', JSON.stringify({ 'first-hammer': { completed: true } }));
    render(<App />);
    powerOn();
    openMenu();
    click(/^How to play/);
    expect(screen.getByText('Pick a row.')).toBeTruthy();
    // Escape closes How to play first, and the menu is still there under it.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Pick a row.')).toBeNull();
    expect(menu()).not.toBeNull();
    click(/^How to play/);
    click('Play the tutorial');
    await go(window.location.hash);
    expect(window.location.hash).toBe('#/attack/first-hammer');
    expect(coach()).not.toBeNull();
  });
});

describe('guided first contract', () => {
  it('starts with one instruction and only the controls it needs', () => {
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
    expect(screen.getByText('This is the chip.')).toBeTruthy();
    expect(coach()!.textContent).toContain('STEP 1 / 6');
    expect(has('Run')).toBe(true);
    expect(has('Step')).toBe(false);
    expect(has('Skip to end')).toBe(false);
    expect(document.querySelector('.speed')).toBeNull();
    expect(document.querySelector('.stat-grid')).toBeNull();
    expect(document.querySelector('.internals')).toBeNull();
    // Only the row the tutorial is about can be picked.
    expect(has(/Row 5, attacker/)).toBe(true);
    expect(has(/Row 10, attacker/)).toBe(false);
  });

  it('teaches by doing, one step at a time, and ends with the full contract unlocked', async () => {
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
    await waitFor(() => expect(document.activeElement).toBe(button(/^Next/)));

    click(/^Next/);
    expect(screen.getByText('This is the lock bit.')).toBeTruthy();
    click(/^Next/);
    expect(screen.getByText('Pick the row next to it.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(button(/Row 5, attacker/)));

    click(/Row 5, attacker/);
    expect(screen.getByText('Press Run.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(button('Run')));

    click('Run');
    expect(screen.getByText('Watch the lock bit leak.')).toBeTruthy();
    await runFrames(10);
    expect(coach()!.textContent).toMatch(/Lock charge \d+%/);
    expect(screen.queryByText('The lock bit flipped.')).toBeNull();

    await runFrames(40);
    expect(screen.getByText('The lock bit flipped.')).toBeTruthy();
    // The paperwork waits until the tutorial is finished.
    expect(document.querySelector('.result-sheet')).toBeNull();
    expect(progress()['first-hammer']).toMatchObject({ completed: true, stars: 3 });

    click(/^Finish/);
    expect(coach()).toBeNull();
    expect(document.querySelector('.result-sheet [role="status"]')!.textContent).toBe('BREACHED');
    expect(screen.getByLabelText('3 of 3 stars')).toBeTruthy();
    expect(document.querySelector('.speed')).not.toBeNull();
    expect(settings().tutorialDone).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(button('Next contract')));

    // Replay puts the full contract back on the bench.
    click('Retry');
    expect(document.querySelector('.result-sheet')).toBeNull();
    expect(has('Step')).toBe(true);
    expect(has('Skip to end')).toBe(true);

    // Coming back later is the plain contract.
    await go('#/bench');
    await go('#/attack/first-hammer');
    expect(coach()).toBeNull();
    expect(has(/Row 10, attacker/)).toBe(true);
  });

  it('follows a player who acts ahead of the instructions or undoes a step', () => {
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
    click(/Row 5, attacker/);
    expect(screen.getByText('Press Run.')).toBeTruthy();
    click(/Step 1: row 5\. Remove\./);
    expect(screen.getByText('This is the chip.')).toBeTruthy();
  });

  it('can be skipped with the button, or with Escape and then Enter', async () => {
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
    click('Skip tutorial');
    expect(coach()).toBeNull();
    expect(has(/Row 10, attacker/)).toBe(true);
    expect(has('Step')).toBe(true);
    expect(settings().tutorialDone).toBe(true);

    localStorage.clear();
    cleanup();
    render(<App />);
    expect(coach()).not.toBeNull();
    // Escape asks first, and the tutorial is still there behind the question.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(coach()).not.toBeNull();
    expect(settings().tutorialDone).toBeUndefined();
    fireEvent.keyDown(document.activeElement ?? window, { key: 'Enter' });
    expect(coach()).toBeNull();
    expect(settings().tutorialDone).toBe(true);
  });

  it('announces each instruction to screen readers', () => {
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
    const live = coach()!.querySelector('[role="status"]')!;
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toContain('This is the chip.');
    click(/^Next/);
    expect(live.textContent).toContain('This is the lock bit.');
  });
});

describe('arriving by link with nothing saved', () => {
  it('points to the tutorial without getting in the way', async () => {
    window.location.hash = '#/attack/sandwich';
    render(<App />);
    const link = screen.getByRole('link', { name: 'Play the tutorial' });
    expect(link.getAttribute('href')).toBe('#/attack/first-hammer');
    // The level is fully playable with the banner showing.
    click(/Row 5, attacker/);
    click('Step');
    expect(document.querySelector('.stat-grid dd')!.textContent).toMatch(/^1\//);
    click('Dismiss');
    expect(screen.queryByRole('link', { name: 'Play the tutorial' })).toBeNull();
  });

  it('stays away from players who have a save, and from the tutorial itself', async () => {
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
    expect(screen.queryByRole('link', { name: 'Play the tutorial' })).toBeNull();
    cleanup();

    localStorage.setItem('hammer-time:progress:v1', JSON.stringify({ sandwich: { completed: true } }));
    window.location.hash = '#/attack/table-flood';
    render(<App />);
    expect(screen.queryByRole('link', { name: 'Play the tutorial' })).toBeNull();
  });
});

describe('contract 1 on the bench', () => {
  const open = () => {
    localStorage.setItem('hammer-time:settings:v1', JSON.stringify({ muted: false, tutorialDone: true }));
    window.location.hash = '#/attack/first-hammer';
    render(<App />);
  };
  const sheet = () => document.querySelector('.result-sheet');

  it('keeps every reading available as text beside the drawn instruments', () => {
    open();
    const meter = screen.getByRole('meter', { name: 'Lock bit charge' });
    expect(meter.getAttribute('aria-valuenow')).toBe('100');
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('0/128');
    click(/Row 5, attacker/);
    click('Step');
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('1/128');
    expect(Number(meter.getAttribute('aria-valuenow'))).toBeLessThan(100);
  });

  it('stamps a win BREACHED, lands the stars and saves them', async () => {
    open();
    click(/Row 5, attacker/);
    click('Run');
    await runFrames(50);
    await waitFor(() => expect(sheet()).not.toBeNull(), { timeout: 3000 });
    expect(sheet()!.querySelector('[role="status"]')!.textContent).toBe('BREACHED');
    expect(screen.getByLabelText('3 of 3 stars')).toBeTruthy();
    expect(sheet()!.textContent).toContain('flipped on tick 45');
    expect(progress()['first-hammer']).toMatchObject({ completed: true, stars: 3, bestTicks: 45 });
  });

  it('stamps a failed run HELD and says why in plain words', async () => {
    open();
    click(/Row 10, attacker/);
    click('Skip to end');
    await waitFor(() => expect(sheet()).not.toBeNull(), { timeout: 2000 });
    expect(sheet()!.querySelector('[role="status"]')!.textContent).toBe('LOCK BIT HELD');
    expect(sheet()!.textContent).toContain('Row 10 is 4 rows away from the lock bit');
    expect(progress()['first-hammer'].failedRuns).toBe(1);

    click('Retry');
    expect(sheet()).toBeNull();
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('0/128');
    // The pattern is kept, so the player can see what to change.
    expect(has(/Step 1: row 10\. Remove\./)).toBe(true);
  });
});
