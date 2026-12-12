// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';

/**
 * Leaving a level and coming back from the menu must start a clean run:
 * empty pattern, tick 0, the level's starting defense and default sandbox
 * settings. Saved progress (cleared levels, best scores, failed run counts)
 * persists on purpose and is checked separately.
 */

beforeAll(() => {
  // jsdom lacks these browser APIs. The canvas draws nothing, which is fine here.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = (() => {}) as never;
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

afterEach(() => cleanup());

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

const tick = () => document.querySelector('.stat-grid dd')!.textContent!;
const chips = () => document.querySelectorAll('.chip').length;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('leaving and re-entering a level', () => {
  it('attack level: pattern, tick and result are cleared', async () => {
    window.location.hash = '#/attack/sandwich';
    render(<App />);
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    click('Step');
    click('Step');
    click('Step');
    expect(tick()).toMatch(/^3\//);
    expect(chips()).toBe(2);

    await go('#/');
    expect(screen.getByRole('button', { name: 'Start hammering' })).toBeTruthy();
    await go('#/attack/sandwich');

    await waitFor(() => expect(tick()).toMatch(/^0\//));
    expect(chips()).toBe(0);
    expect(screen.getByText(/Click an attacker row/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Run' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('attack level: a finished run is gone, but saved progress persists on purpose', async () => {
    window.location.hash = '#/attack/the-wall';
    render(<App />);
    click(/Row 5, attacker/);
    click('Skip to end');
    expect(screen.getByText('TARGET HELD')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Concede' })).toBeTruthy();

    await go('#/');
    await go('#/attack/the-wall');

    await waitFor(() => expect(tick()).toMatch(/^0\//));
    expect(screen.queryByText('TARGET HELD')).toBeNull();
    expect(chips()).toBe(0);
    // The failed run count is progress, stored on purpose.
    const saved = JSON.parse(localStorage.getItem('hammer-time:progress:v1')!);
    expect(saved['the-wall'].failedRuns).toBe(1);
  });

  it('defender level: the chosen defense resets to the level start', async () => {
    window.location.hash = '#/defend/flood-warning';
    render(<App />);
    const trr = () => screen.getByRole('radio', { name: /TRR/ }) as HTMLInputElement;
    const graphene = () => screen.getByRole('radio', { name: /Graphene/ }) as HTMLInputElement;
    expect(trr().checked).toBe(true);
    fireEvent.click(graphene());
    expect(graphene().checked).toBe(true);
    click('Step');
    click('Step');
    expect(tick()).toMatch(/^2\//);

    await go('#/');
    await go('#/defend/flood-warning');

    await waitFor(() => expect(trr().checked).toBe(true));
    expect(graphene().checked).toBe(false);
    expect(tick()).toMatch(/^0\//);
  });

  it('sandbox: settings, defense, preset and pattern return to defaults', async () => {
    window.location.hash = '#/sandbox';
    render(<App />);
    const d2 = () => document.querySelector('output[for="sb-d2"]')!.textContent;
    const noDefense = () => screen.getByRole('radio', { name: /No defense/ }) as HTMLInputElement;
    expect(d2()).toBe('0.0000');
    click('Half-Double');
    expect(d2()).toBe('0.0015');
    expect(noDefense().checked).toBe(false);
    expect(chips()).toBe(2);
    click('Step');

    await go('#/');
    await go('#/sandbox');

    await waitFor(() => expect(d2()).toBe('0.0000'));
    expect(noDefense().checked).toBe(true);
    expect(chips()).toBe(0);
    expect(tick()).toBe('0');
    expect(screen.getByRole('button', { name: 'Half-Double' }).getAttribute('aria-pressed')).toBe('false');
  });
});
