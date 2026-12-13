// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { LAYER_DIALOG, LAYER_GUIDE, LAYER_NOTE, LAYER_PAGE, escapeTakenAbove, pushEscape } from './escape';

/** One Escape closes one thing: whatever is on top. */

const off: (() => void)[] = [];
const push = (layer: number, log: string[], name: string) => {
  const remove = pushEscape(layer, () => log.push(name));
  off.push(remove);
  return remove;
};
const escape = (init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true, ...init });
  window.dispatchEvent(event);
  return event;
};

afterEach(() => {
  while (off.length) off.pop()!();
});

describe('the Escape stack', () => {
  it('does nothing, and claims nothing, when nothing is open', () => {
    expect(escape().defaultPrevented).toBe(false);
    expect(escapeTakenAbove(LAYER_PAGE)).toBe(false);
  });

  it('hands the key to the highest layer only', () => {
    const log: string[] = [];
    push(LAYER_PAGE, log, 'pause menu');
    const note = push(LAYER_NOTE, log, 'callout');
    const guide = push(LAYER_GUIDE, log, 'tutorial');
    expect(escape().defaultPrevented).toBe(true);
    expect(log).toEqual(['callout']);
    note();
    escape();
    expect(log).toEqual(['callout', 'tutorial']);
    guide();
    escape();
    expect(log).toEqual(['callout', 'tutorial', 'pause menu']);
  });

  it('closes dialogs in the reverse of the order they were opened', () => {
    const log: string[] = [];
    push(LAYER_PAGE, log, 'page');
    const pause = push(LAYER_DIALOG, log, 'pause');
    const settings = push(LAYER_DIALOG, log, 'settings');
    escape();
    settings();
    escape();
    pause();
    escape();
    expect(log).toEqual(['settings', 'pause', 'page']);
  });

  it('says when something above the page has the key, so shortcuts can stand down', () => {
    const log: string[] = [];
    push(LAYER_PAGE, log, 'page');
    expect(escapeTakenAbove(LAYER_NOTE)).toBe(false);
    const note = push(LAYER_NOTE, log, 'callout');
    expect(escapeTakenAbove(LAYER_PAGE)).toBe(true);
    expect(escapeTakenAbove(LAYER_NOTE)).toBe(false);
    const dialog = push(LAYER_DIALOG, log, 'dialog');
    expect(escapeTakenAbove(LAYER_NOTE)).toBe(true);
    dialog();
    note();
    expect(escapeTakenAbove(LAYER_PAGE)).toBe(false);
  });

  it('leaves other keys, held keys and key combinations alone', () => {
    const log: string[] = [];
    push(LAYER_PAGE, log, 'page');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(escape({ repeat: true }).defaultPrevented).toBe(false);
    expect(escape({ ctrlKey: true }).defaultPrevented).toBe(false);
    expect(escape({ metaKey: true }).defaultPrevented).toBe(false);
    expect(log).toEqual([]);
  });

  it('forgets a handler once it is taken off, even if it is taken off twice', () => {
    const log: string[] = [];
    const remove = push(LAYER_DIALOG, log, 'dialog');
    remove();
    remove();
    expect(escape().defaultPrevented).toBe(false);
    expect(log).toEqual([]);
  });
});
