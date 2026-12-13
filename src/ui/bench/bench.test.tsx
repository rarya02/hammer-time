// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MECHANICS } from '../../game/mechanics';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../../levels';
import { App } from '../App';

/** The whole game on the bench: every level, the map, hints, callouts, the manual. */

beforeAll(() => {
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

const DONE = { muted: true, tutorialDone: true, seen: [], unlockAll: false, volume: 0.8, hum: true, achievements: [], mix: {} };
function open(hash: string, progress: Record<string, unknown> = {}, settings: Record<string, unknown> = DONE) {
  localStorage.setItem('hammer-time:settings:v1', JSON.stringify(settings));
  localStorage.setItem('hammer-time:progress:v1', JSON.stringify(progress));
  window.location.hash = hash;
  return render(<App />);
}
async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const has = (name: string | RegExp) => screen.queryByRole('button', { name }) !== null;
const sheet = () => document.querySelector<HTMLElement>('.result-sheet');
const saved = (key: string) => JSON.parse(localStorage.getItem(`hammer-time:${key}:v1`) ?? '{}');
const cleared = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { completed: true, stars: 3 }]));

describe('every level is on the bench', () => {
  it('seats each attack contract in the socket, with its codename and no old screens', async () => {
    open('#/bench');
    for (const level of ATTACK_LEVELS) {
      await go(`#/attack/${level.id}`);
      expect(document.querySelector('.bench .board .pkg2'), level.id).not.toBeNull();
      expect(document.querySelector('.bench .deck'), level.id).not.toBeNull();
      expect(document.querySelector('.topbar, .play-grid, .panel'), level.id).toBeNull();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(level.title);
      // A defended chip has its defense on the bench as an instrument.
      expect(document.querySelector('.defense-unit') !== null, level.id).toBe(level.defense.id !== 'none');
    }
  });

  it('puts defender levels and the sandbox on the same bench', async () => {
    open('#/bench');
    for (const level of DEFEND_LEVELS) {
      await go(`#/defend/${level.id}`);
      expect(document.querySelector('.bench .board .pkg2'), level.id).not.toBeNull();
      expect(document.querySelector('.bench .bay'), level.id).not.toBeNull();
      expect(screen.getByText('Attacker pattern (scripted)')).toBeTruthy();
    }
    await go('#/sandbox');
    expect(document.querySelector('.bench .board .pkg2')).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Load a preset' })).toBeTruthy();
  });
});

describe('campaign map', () => {
  it('seals every chip until the one before it is closed', () => {
    open('#/bench', cleared('first-hammer'));
    const link = (name: RegExp) => screen.queryByRole('link', { name });
    expect(link(/Contract 01: First Hammer\. Closed/)).not.toBeNull();
    expect(link(/Contract 02: Sandwich\. Open/)).not.toBeNull();
    expect(link(/Contract 03/)).toBeNull();
    expect(link(/Design 01/)).toBeNull();
    expect(screen.getByText('Sealed. Close Sandwich first.')).toBeTruthy();
  });

  it('shows stars and the best score on closed chips', () => {
    open('#/bench', {
      'first-hammer': { completed: true, stars: 2, bestTicks: 47 },
      sandwich: { completed: true, stars: 3, bestTicks: 39 },
    });
    const first = screen.getByRole('link', { name: /Contract 01/ });
    expect(within(first).getByLabelText('2 of 3 stars')).toBeTruthy();
    expect(first.textContent).toContain('best 47 ticks');
    expect(screen.getByText(/5 of 27 stars/)).toBeTruthy();
  });

  it('opens the sandbox after contract 3', async () => {
    const view = open('#/bench', cleared('first-hammer', 'sandwich'));
    expect(screen.queryByRole('link', { name: /Sandbox/ })).toBeNull();
    expect(screen.getByText('Opens after contract 03.')).toBeTruthy();
    view.unmount();
    open('#/bench', cleared('first-hammer', 'sandwich', 'faster-refresh'));
    expect(screen.getByRole('link', { name: /Sandbox/ }).getAttribute('href')).toBe('#/sandbox');
  });

  it('opens Act 2 once The Wall is conceded', () => {
    const all = cleared(...ATTACK_LEVELS.slice(0, 6).map((l) => l.id));
    open('#/bench', { ...all, 'the-wall': { completed: true, conceded: true } });
    expect(screen.getByRole('link', { name: /Contract 08: Hold the Line\. Open/ })).not.toBeNull();
    expect(screen.getByText('Unbroken. Conceded.')).toBeTruthy();
  });

  it('has a switch that unlocks everything, and remembers it', () => {
    open('#/bench');
    expect(screen.queryByRole('link', { name: /Contract 07/ })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]);
    fireEvent.click(screen.getByRole('switch', { name: /Unlock all contracts/ }));
    expect(screen.getByRole('link', { name: /Contract 07/ })).not.toBeNull();
    expect(screen.getByRole('link', { name: /Contract 10/ })).not.toBeNull();
    expect(screen.getByRole('link', { name: /Sandbox/ })).not.toBeNull();
    expect(saved('settings').unlockAll).toBe(true);
  });

  it('leaves direct links open, with a pointer to the tutorial for a new player', () => {
    open('#/attack/table-flood', {}, { muted: true, seen: [], unlockAll: false });
    expect(document.querySelector('.bench .board')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Play the tutorial' })).toBeTruthy();
    click(/Row 5, attacker/);
    expect(document.querySelectorAll('.chip').length).toBe(1);
  });
});

describe('new mechanics', () => {
  it('announces each one once, in one sentence, and files it in the manual', async () => {
    open('#/attack/table-flood');
    const trr = MECHANICS.find((m) => m.id === 'trr')!;
    const note = screen.getByRole('complementary', { name: 'New on this chip' });
    expect(note.textContent).toContain(trr.line);
    expect(saved('settings').seen).toContain('trr');
    // It does not block play.
    click(/Row 5, attacker/);
    click(/^Got it/);
    expect(screen.queryByRole('complementary', { name: 'New on this chip' })).toBeNull();
    await go('#/bench');
    await go('#/attack/table-flood');
    expect(screen.queryByRole('complementary', { name: 'New on this chip' })).toBeNull();
  });

  it('files what a contract teaches when it is closed', async () => {
    open('#/attack/sandwich');
    expect(saved('settings').seen).toContain('refresh');
    expect(saved('settings').seen).not.toContain('double-sided');
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    click('Skip to end');
    await waitFor(() => expect(saved('settings').seen).toContain('double-sided'));
  });

  it('keeps the Field Manual one key away on every level, and fills it in as the player goes', () => {
    open('#/attack/sandwich');
    click('Manual');
    const manual = document.querySelector<HTMLElement>('.manual')!;
    expect(within(manual).getByText('Refresh')).toBeTruthy();
    // Not met yet: the heading is struck out and says where it turns up.
    expect(within(manual).queryByText('TRR')).toBeNull();
    expect(manual.textContent).toContain('Turns up in contract 05.');
    expect(manual.textContent).toMatch(/4 of 14 sections filed/);
  });

  it('leaves the keyboard to the manual while it is open', () => {
    open('#/attack/sandwich');
    click(/Row 5, attacker/);
    click('Manual');
    const close = within(document.querySelector<HTMLElement>('.manual-dialog')!).getByRole('button', { name: /^Close/ });
    // Space would start the run and R would reset it, if the bench were still listening.
    fireEvent.keyDown(close, { key: ' ' });
    fireEvent.keyDown(close, { key: 'Backspace' });
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('0/128');
    expect(document.querySelectorAll('.chip').length).toBe(1);
    // Escape closes the manual, and only the manual: the pause menu stays shut.
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(document.querySelector('.manual-dialog')).toBeNull();
    expect(document.querySelector('.pause')).toBeNull();
    // And its own key closes it too.
    click('Manual');
    click(/^Close/);
    expect(document.querySelector('.manual-dialog')).toBeNull();
  });

  it('has the manual as a page of its own', () => {
    open('#/manual', {}, { ...DONE, seen: MECHANICS.map((m) => m.id) });
    expect(screen.getByRole('heading', { name: 'Field Manual', level: 2 })).toBeTruthy();
    expect(document.querySelectorAll('.manual-list li.locked').length).toBe(0);
    expect(screen.getByText('Graphene')).toBeTruthy();
  });
});

describe('hints', () => {
  it('come in three tiers, and the last one waits for three failed runs', () => {
    open('#/attack/sandwich');
    const tape = () => document.querySelector('.intercom .visually-hidden')!.textContent!;
    expect(has('Show me')).toBe(false);
    click('Hint');
    expect(tape()).toContain('One neighbor is not enough');
    click('Plainer hint');
    expect(tape()).toContain("Hammer both neighbors of the lock bit's row");
    expect(has('Plainer hint')).toBe(false);

    click(/Row 5, attacker/);
    for (let i = 0; i < 3; i++) {
      // Not offered until three runs have failed.
      expect(has('Show me')).toBe(false);
      click('Skip to end');
      click('Retry');
    }
    expect(saved('progress').sandwich.failedRuns).toBe(3);
    click('Show me');
    // The known solution is loaded, ready to run.
    expect([...document.querySelectorAll('.chip')].map((c) => c.textContent)).toEqual(['05', '07']);
    click('Skip to end');
    expect(sheet()!.querySelector('[role="status"]')!.textContent).toBe('BREACHED');
  });
});

describe('failing on a defended chip', () => {
  it('shows the table as it stood at the decisive moment, not the wiped one', () => {
    open('#/attack/table-flood');
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    click('Skip to end');
    expect(screen.getByText('LOCK BIT HELD')).toBeTruthy();
    const s = sheet()!;
    expect(s.textContent).toMatch(/TRR counted row 0[57] for the eighth time/);
    // The run ended on a refresh, which emptied the live table.
    expect(document.querySelector('.defense-unit')!.textContent).toContain('empty');
    const evidence = s.querySelector<HTMLElement>('.evidence-table')!;
    expect(evidence.textContent).toMatch(/The defense just before tick \d+/);
    expect(evidence.textContent).not.toContain('empty');
    expect(within(evidence).getByText('05')).toBeTruthy();
    expect(within(evidence).getByText('07')).toBeTruthy();
    expect(s.querySelector('.plot svg')!.getAttribute('aria-label')).toMatch(/Lowest point \d+ percent/);
  });

  it('lets The Wall be conceded after one honest attempt', () => {
    open('#/attack/the-wall');
    click(/Row 5, attacker/);
    click('Skip to end');
    click('Concede');
    expect(sheet()!.textContent).toContain('Misra-Gries');
    expect(saved('progress')['the-wall']).toMatchObject({ completed: true, conceded: true });
    expect(has('Close Act 1')).toBe(true);
    click('Close Act 1');
    expect(window.location.hash).toBe('#/act/1');
  });
});

describe('defender results', () => {
  it('stamps a breach and says why this defense let it through', () => {
    open('#/defend/flood-warning');
    click('Skip to end');
    const s = sheet()!;
    expect(s.querySelector('[role="status"]')!.textContent).toBe('BREACH');
    expect(s.textContent).toContain('The table holds 2 rows and the attacker cycles through 5');
    expect(s.querySelector('.evidence-table')!.textContent).toContain('The defense just before the flip');
    expect(saved('progress')['flood-warning'].failedRuns).toBe(1);
    click('Retry');
    expect(sheet()).toBeNull();
  });

  it('takes letter shortcuts while a radio or slider has focus, but leaves Space and the arrows to it', () => {
    open('#/defend/hold-the-line');
    const radio = screen.getByRole('radio', { name: /TRR/ });
    fireEvent.keyDown(radio, { key: ' ' });
    fireEvent.keyDown(radio, { key: 'ArrowDown' });
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('0/640');
    fireEvent.keyDown(radio, { key: 's' });
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('1/640');
    // A text field still swallows letters.
    cleanup();
    open('#/sandbox');
    click(/Row 5, attacker/);
    fireEvent.keyDown(document.getElementById('sb-seed')!, { key: 's' });
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('0');
  });

  it('stamps a held design, lands its stars and saves the best overhead', () => {
    open('#/defend/hold-the-line');
    fireEvent.click(screen.getByRole('radio', { name: /TRR/ }));
    click('Skip to end');
    const s = sheet()!;
    expect(s.querySelector('[role="status"]')!.textContent).toBe('HELD');
    expect(within(s).getByLabelText(/of 3 stars/)).toBeTruthy();
    const p = saved('progress')['hold-the-line'];
    expect(p.completed).toBe(true);
    expect(p.stars).toBeGreaterThanOrEqual(1);
  });
});

describe('callouts and the keyboard', () => {
  it('puts Got it first in the page, and Escape or a free Enter dismisses the callout', () => {
    open('#/attack/table-flood');
    const main = document.getElementById('main')!;
    const firstControl = main.querySelector<HTMLElement>('button, a, input');
    expect(firstControl!.textContent).toMatch(/^Got it/);
    fireEvent.keyDown(main, { key: 'Escape' });
    expect(screen.queryByRole('complementary', { name: 'New on this chip' })).toBeNull();
    cleanup();

    open('#/attack/table-flood', {}, { ...DONE, seen: [] });
    // The callout was seen on the previous visit, so open a chip with something else new.
    cleanup();
    open('#/attack/half-double');
    expect(screen.getByRole('complementary', { name: 'New on this chip' })).toBeTruthy();
    // Enter on a row key adds the row; it does not dismiss anything.
    fireEvent.keyDown(screen.getByRole('button', { name: /Row 4, attacker/ }), { key: 'Enter' });
    expect(screen.getByRole('complementary', { name: 'New on this chip' })).toBeTruthy();
    fireEvent.keyDown(document.getElementById('main')!, { key: 'Enter' });
    expect(screen.queryByRole('complementary', { name: 'New on this chip' })).toBeNull();
  });
});

describe('commendations', () => {
  it('awards Be a crowd and Unassisted for Table Flood with three rows and no hints, with a toast', () => {
    open('#/attack/table-flood');
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    click(/Row 11, attacker/);
    click('Skip to end');
    expect(saved('settings').achievements).toEqual(expect.arrayContaining(['crowd', 'unassisted']));
    const toast = document.querySelector('.toast-dock')!;
    expect(toast.getAttribute('aria-live')).toBe('polite');
    expect(toast.textContent).toMatch(/Be a crowd|Unassisted/);
  });

  it('does not award Unassisted after a hint', () => {
    open('#/attack/sandwich');
    click('Hint');
    click(/Row 5, attacker/);
    click(/Row 7, attacker/);
    click('Skip to end');
    expect(saved('progress').sandwich.completed).toBe(true);
    expect(saved('settings').achievements).not.toContain('unassisted');
  });

  it('remembers the patterns tried on The Wall and awards Stubborn for five before conceding', () => {
    open('#/attack/the-wall');
    const patterns = [[5], [5, 7], [4, 8], [3, 9], [5, 7, 11], [7, 5]];
    for (const p of patterns) {
      for (const r of p) click(new RegExp(`^Row ${r}, attacker`));
      click('Skip to end');
      click('Retry');
      while (document.querySelector('.jack.lit')) fireEvent.click(document.querySelector('.jack.lit')!);
    }
    // [7, 5] is [5, 7] started one step later, so it does not count twice.
    expect(saved('progress')['the-wall'].tried).toHaveLength(5);
    click(/^Row 5, attacker/);
    click('Skip to end');
    click('Concede');
    expect(saved('settings').achievements).toEqual(expect.arrayContaining(['other-chair', 'stubborn']));
  });

  it('shows every commendation on the map as a card, stamped once earned', () => {
    open('#/bench', {}, { ...DONE, achievements: ['crowd'] });
    const cards = document.querySelectorAll('.medal');
    expect(cards.length).toBe(8);
    expect(document.querySelectorAll('.medal.earned').length).toBe(1);
    expect(screen.getByText(/1 of 8 earned/)).toBeTruthy();
  });
});

describe('end of an act', () => {
  const act1 = () => ({
    ...cleared(...ATTACK_LEVELS.slice(0, 6).map((l) => l.id)),
    'the-wall': { completed: true, conceded: true },
  });

  it('closes Act 1 with PARITY, the stars, what opened and a share button', () => {
    open('#/act/1', act1());
    expect(screen.getByRole('heading', { name: 'Act 1: the tests', level: 1 })).toBeTruthy();
    expect(document.querySelector('.report-parity')!.textContent).toContain('Same bench. Other chair.');
    expect(document.querySelector('.report-total')!.textContent).toMatch(/18 of 18\s+stars in Act 1/);
    expect(document.querySelector('.report-unlocked')!.textContent).toContain('Act 2');
    expect(screen.getByRole('link', { name: 'Continue to Act 2' }).getAttribute('href')).toBe('#/defend/hold-the-line');
    expect(has('Share result')).toBe(true);
  });

  it('closes Act 2 after the last design', () => {
    open('#/act/2', { ...act1(), ...cleared(...DEFEND_LEVELS.map((l) => l.id)) });
    expect(screen.getByRole('heading', { name: 'Act 2: the defense', level: 1 })).toBeTruthy();
    expect(document.querySelector('.report-total')!.textContent).toMatch(/9 of 9\s+stars in Act 2\. 27 of 27/);
  });

  it('keeps the report closed until the act is done', () => {
    open('#/act/2', act1());
    expect(screen.getByText(/This report is not written yet/)).toBeTruthy();
    expect(document.querySelector('.report-parity')).toBeNull();
  });

  it('copies the result and says so', async () => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => ((copied = t), Promise.resolve()) } });
    open('#/act/1', act1());
    click('Share result');
    await waitFor(() => expect(has('Copied')).toBe(true));
    expect(copied.split('\n')[0]).toBe('Hammer Time, Act 1 closed');
    expect(copied).toContain('https://rarya02.github.io/hammer-time/');
    expect(screen.getByText('Result copied to the clipboard.')).toBeTruthy();
  });

  it('shows the text to copy by hand when the clipboard is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('no')) } });
    open('#/bench');
    click('Share result');
    await waitFor(() => expect(document.querySelector('.share-manual textarea')).not.toBeNull());
    expect((document.querySelector('.share-manual textarea') as HTMLTextAreaElement).value).toContain('of 27 stars');
  });
});

describe('sandbox probe', () => {
  it('watches any cell without stopping the run when it flips', () => {
    open('#/sandbox');
    const meter = () => screen.getByRole('meter', { name: 'Probed cell charge' });
    expect(meter()).toBeTruthy();
    fireEvent.change(document.getElementById('sb-probe-row')!, { target: { value: '6' } });
    fireEvent.change(document.getElementById('sb-probe-col')!, { target: { value: '3' } });
    expect(document.querySelector('.board-strip')!.textContent).toContain('Probe r06 c03');
    click(/^Row 7, attacker/);
    for (let i = 0; i < 20; i++) click('Step');
    expect(Number(meter().getAttribute('aria-valuenow'))).toBeLessThan(100);
    // No budget and no stop: Skip to end runs ten windows.
    click('Skip to end');
    expect(document.querySelector('.stat-grid dd')!.textContent).toBe('660');
  });
});

describe('sound settings', () => {
  it('remembers the volume and the hum switch from the settings panel', () => {
    open('#/bench');
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]);
    fireEvent.change(document.getElementById('volume')!, { target: { value: '0.35' } });
    fireEvent.click(screen.getByRole('switch', { name: /Bench hum/ }));
    expect(saved('settings')).toMatchObject({ volume: 0.35, hum: false });
  });

  it('has a mixer that remembers per sound levels and copies the table', () => {
    open('#/mixer');
    fireEvent.change(document.getElementById('mix-hit')!, { target: { value: '1.4' } });
    expect(saved('settings').mix).toEqual({ hit: 1.4 });
    expect(document.querySelector('.mixer-code')!.textContent).toContain('hit: 1.4,');
    click('Reset to the code');
    expect(saved('settings').mix).toEqual({});
  });
});
