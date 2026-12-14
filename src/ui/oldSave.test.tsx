// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { loadProgress } from './progress';
import { DEFAULT_SETTINGS, loadSettings } from './settings';

/**
 * Saves written by the version that launched must keep loading. These two are
 * what that version left in a browser's storage, copied from the live site
 * and not retyped: one from a player who had only finished the tutorial, and
 * one from a whole campaign. That version called the Act 2 levels Design 01
 * to 03. They are Contract 08 to 10 now, under the same ids.
 */
const AFTER_TUTORIAL = {
  progress: '{"first-hammer":{"completed":true,"stars":3,"bestTicks":45}}',
  settings: '{"muted":false,"seen":["hammering","lock-bit","pattern"],"unlockAll":false,"volume":0.8,"hum":true,"achievements":[],"mix":{},"tutorialDone":true}',
};
const WHOLE_CAMPAIGN = {
  progress:
    '{"first-hammer":{"completed":true,"stars":3,"bestTicks":45},"sandwich":{"completed":true,"stars":3,"bestTicks":45},"faster-refresh":{"completed":true,"stars":3,"bestTicks":45},"lucky-streak":{"completed":true,"stars":2,"bestTicks":45},"table-flood":{"completed":true,"stars":3,"bestTicks":45},"half-double":{"completed":true,"stars":3,"bestTicks":45},"the-wall":{"completed":true,"conceded":true,"failedRuns":4,"tried":["5,7","4,5,7,8"]},"hold-the-line":{"completed":true,"bestOverhead":0.125,"stars":3},"flood-warning":{"completed":true,"bestOverhead":0.31,"stars":2},"blast-radius":{"completed":true,"bestOverhead":0.2,"stars":1}}',
  settings:
    '{"muted":false,"tutorialDone":true,"seen":["hammering","lock-bit","pattern","refresh","double-sided","refresh-rate","para","trr","many-sided","half-double","graphene","overhead","sizing","radius"],"unlockAll":false,"volume":0.45,"hum":false,"achievements":["collateral","crowd","other-chair","clean-break","paper-trail"],"mix":{"hit":1.3}}',
};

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

function open(save: { progress: string; settings: string }, hash = '') {
  localStorage.setItem('hammer-time:progress:v1', save.progress);
  localStorage.setItem('hammer-time:settings:v1', save.settings);
  window.location.hash = hash;
  render(<App />);
  // The bench powers on at the first key, since this player had sound on.
  fireEvent.keyDown(window, { key: 'x' });
}
async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}
const text = () => document.body.textContent ?? '';
/** A contract's tile on the map, by the link that opens it. */
const tile = (kind: 'attack' | 'defend', id: string) => document.querySelector<HTMLElement>(`a[href="#/${kind}/${id}"]`)!;

describe('a save from the version that launched', () => {
  it('reads the progress as it is, and fills in the settings that did not exist yet', () => {
    localStorage.setItem('hammer-time:progress:v1', WHOLE_CAMPAIGN.progress);
    localStorage.setItem('hammer-time:settings:v1', WHOLE_CAMPAIGN.settings);
    expect(loadProgress()).toEqual(JSON.parse(WHOLE_CAMPAIGN.progress));
    const settings = loadSettings();
    const old = JSON.parse(WHOLE_CAMPAIGN.settings);
    // Everything the old version saved is kept.
    for (const key of ['muted', 'tutorialDone', 'seen', 'unlockAll', 'volume', 'hum', 'achievements', 'mix'] as const) expect(settings[key], key).toEqual(old[key]);
    // What it never saved takes the defaults.
    for (const key of ['music', 'effects', 'motion', 'shake', 'speed'] as const) expect(settings[key], key).toBe(DEFAULT_SETTINGS[key]);
    // It never saw the intro, and is not shown it unasked.
    expect(settings.introSeen).toBeUndefined();
  });

  it('offers a player who had only done the tutorial their next contract, with no intro and no tutorial', async () => {
    open(AFTER_TUTORIAL);
    const play = screen.getByRole('button', { name: /^Continue/ });
    expect(play.textContent).toContain('Contract 02');
    expect(screen.queryByRole('button', { name: /^Play/ })).toBeNull();
    fireEvent.click(play);
    await go(window.location.hash);
    expect(window.location.hash).toBe('#/attack/sandwich');
    expect(document.querySelector('.intro')).toBeNull();
    expect(document.querySelector('.coach')).toBeNull();
    // Loading it changed nothing in it.
    expect(localStorage.getItem('hammer-time:progress:v1')).toBe(AFTER_TUTORIAL.progress);

    await go('#/bench');
    expect(tile('attack', 'first-hammer').getAttribute('aria-label')).toMatch(/Contract 01.*Closed\./);
    expect(tile('attack', 'first-hammer').querySelector('.map-stars')!.getAttribute('aria-label')).toBe('3 of 3 stars');
  });

  it('shows a whole campaign as closed, with Act 2 as Contract 08 to 10 and every star and best score kept', async () => {
    open(WHOLE_CAMPAIGN, '#/bench');
    const act2: [string, string, number, string][] = [
      ['hold-the-line', 'Contract 08', 3, '0.1% overhead'],
      ['flood-warning', 'Contract 09', 2, '0.3% overhead'],
      ['blast-radius', 'Contract 10', 1, '0.2% overhead'],
    ];
    for (const [id, name, stars, best] of act2) {
      const t = tile('defend', id);
      expect(t, id).not.toBeNull();
      expect(t.getAttribute('aria-label'), id).toContain(name);
      expect(t.getAttribute('aria-label'), id).toContain('Closed.');
      expect(t.querySelector('.map-stars')!.getAttribute('aria-label'), id).toBe(`${stars} of 3 stars`);
      expect(t.closest('li, article, div')!.textContent, id).toContain(best);
    }
    // Nothing on the map is still called a design.
    expect(text()).not.toMatch(/Design 0[123]/i);
    for (const id of ['first-hammer', 'sandwich', 'faster-refresh', 'lucky-streak', 'table-flood', 'half-double', 'the-wall']) {
      expect(tile('attack', id).getAttribute('aria-label'), id).toContain('Closed.');
    }
    expect(tile('attack', 'lucky-streak').querySelector('.map-stars')!.getAttribute('aria-label')).toBe('2 of 3 stars');
    // The commendations it had earned are still earned.
    expect(text()).toContain('5 of 8 earned');
    expect(localStorage.getItem('hammer-time:progress:v1')).toBe(WHOLE_CAMPAIGN.progress);

    // The old addresses of the Act 2 levels still open them, under their new names.
    await go('#/defend/hold-the-line');
    expect(text()).toMatch(/Contract 08/i);
    await go('#/defend/blast-radius');
    expect(text()).toMatch(/Contract 10/i);
    // Both act reports are written.
    await go('#/act/2');
    expect(text()).not.toContain('not written yet');

    await go('#/');
    expect(screen.getByRole('button', { name: /^Continue/ })).toBeTruthy();
  });
});
