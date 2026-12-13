import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { ACHIEVEMENTS } from './achievements';
import { INTRO_BEATS, INTRO_HANDLER, INTRO_SIGN_OFF } from './intro';
import { MECHANICS } from './mechanics';
import { ACT_END, BRIEFS, NUDGES, SANDBOX_BRIEF, TITLE_LINES, TUTORIAL_STEPS, mapLine } from './story';

/**
 * One word for each idea, everywhere: a row is opened, hammering is opening
 * it again and again, a cell leaks, the chip refreshes, a bit flips, the
 * protected bit is the lock bit, and a job is a contract.
 *
 * And one story: the lab's customers pay to have the vendor's chips broken,
 * and the vendor only becomes the customer after The Wall.
 */

const levels = [...ATTACK_LEVELS, ...DEFEND_LEVELS];
const spoken = [
  ...Object.values(BRIEFS).flatMap((b) => [...b.pre, ...b.win, ...b.fail]),
  ...Object.values(NUDGES),
  ...Object.values(ACT_END).flat(),
  ...Object.values(TITLE_LINES),
  ...SANDBOX_BRIEF,
  ...INTRO_HANDLER,
  ...Object.values(INTRO_SIGN_OFF),
  mapLine(null),
  mapLine({ kind: 'attack', name: 'GYPSUM' }),
  mapLine({ kind: 'defend', name: 'ADAMANT A' }),
];
const taught = [
  ...INTRO_BEATS.flatMap((b) => [b.text, b.picture]),
  ...TUTORIAL_STEPS.flatMap((s) => [s.title, s.body]),
  ...MECHANICS.flatMap((m) => [m.title, m.line, m.more]),
  ...levels.flatMap((l) => [l.briefing, l.hint, l.debrief]),
  ...ACHIEVEMENTS.flatMap((a) => [a.requirement, a.note]),
];

describe('one word for each idea', () => {
  it('opens rows: it does not activate, strike, hit or access them', () => {
    for (const line of [...spoken, ...taught]) {
      expect(line, line).not.toMatch(/\b(activat\w*|strikes?|struck|striking|hits?|hitting|access\w*)\b/i);
    }
  });

  it('leaks: cells are not drained or disturbed', () => {
    for (const line of [...spoken, ...taught]) expect(line, line).not.toMatch(/\b(drain\w*|disturb\w*)\b/i);
  });

  it('calls the protected bit the lock bit: not a vault, a target or a victim', () => {
    for (const line of [...spoken, ...taught]) {
      // "Vault grade" is the vendor's own boast, and stays in quotes. Target Row Refresh is the real name of a real defense.
      expect(line.replace(/"vault grade"|Target Row Refresh/gi, ''), line).not.toMatch(/\b(vault|target|victims?|aggressors?)\b/i);
    }
  });

  it('calls every job a contract, in both acts', () => {
    for (const line of [...spoken, ...taught]) expect(line, line).not.toMatch(/\b(designs|a design|levels?|missions?)\b/i);
  });

  it('uses those words where they belong', () => {
    const tutorial = TUTORIAL_STEPS.map((s) => `${s.title} ${s.body}`).join(' ');
    for (const word of ['lock bit', 'open', 'leak', 'flip', 'contract']) expect(tutorial, word).toContain(word);
    const hammering = MECHANICS.find((m) => m.id === 'hammering')!;
    expect(hammering.line).toBe('Opening a row makes the rows right next to it leak a little.');
    expect(hammering.more).toContain('That is hammering');
    expect(MECHANICS.find((m) => m.id === 'refresh')!.line).toContain('refreshes');
    expect(MECHANICS.find((m) => m.id === 'lock-bit')!.line).toContain('closes the contract');
  });
});

describe('the tutorial', () => {
  it('teaches the controls and leaves the bug to the intro', () => {
    const text = TUTORIAL_STEPS.map((s) => `${s.title} ${s.body}`).join(' ');
    // Nothing about charge, refresh or why a neighbor leaks: the intro has said it.
    expect(text).not.toMatch(/charge|refresh|tightly|packed/i);
    expect(TUTORIAL_STEPS.map((s) => s.action)).toEqual(['next', 'next', 'add-row', 'run', 'watch', 'finish']);
  });

  it('still makes sense for a player who skipped the intro', () => {
    const [chip, lock, row, run, watch, done] = TUTORIAL_STEPS;
    // Every step names what it points at and says what to do with it.
    expect(chip.body).toContain('Every square is a cell');
    expect(lock.title).toBe('This is the lock bit.');
    expect(lock.body).toContain('Flip it to close the contract');
    expect(lock.body).toContain('may not open its row');
    expect(row.body).toContain('add it to your pattern');
    expect(run.title).toBe('Press Run.');
    expect(watch.body).toContain('row 06 leaks');
    expect(done.body).toContain('You never opened row 06');
  });
});

describe('one story', () => {
  it('does not have the vendor as the customer before The Wall', () => {
    const actOne = ATTACK_LEVELS.filter((l) => l.id !== 'the-wall').flatMap((l) => [...BRIEFS[l.id].pre, ...BRIEFS[l.id].win, ...BRIEFS[l.id].fail]);
    for (const line of [...actOne, ...BRIEFS['the-wall'].pre, ...Object.values(TITLE_LINES)]) {
      expect(line, line).not.toMatch(/hire|customer: Corvane|Corvane is the customer|red team/i);
    }
  });

  it('has the vendor hire the lab when The Wall is settled, and be the customer in Act 2', () => {
    expect(BRIEFS['the-wall'].win.join(' ')).toContain('They want to hire whoever broke the other six');
    expect(ACT_END[1].join(' ')).toContain('Now Corvane is the customer');
    expect(BRIEFS['hold-the-line'].pre[0]).toBe('New customer: Corvane. Same bench, other chair.');
  });

  it('never calls the player a red team or an employee of the vendor', () => {
    for (const line of [...spoken, ...taught]) expect(line, line).not.toMatch(/red team|Corvane has hired you|audit/i);
  });
});
