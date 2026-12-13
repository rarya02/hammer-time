import { describe, expect, it } from 'vitest';
import { HammerRace, INTRO_BEATS, INTRO_BYTE, INTRO_CHAPTERS, INTRO_FLIP_BIT, INTRO_HANDLER, INTRO_SIGN_OFF, INTRO_TIMELINE, RACE, chaptersFor, handlerLines } from './intro';
import { HANDLER, LAB, VENDOR } from './story';

const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean).length;

describe('the intro', () => {
  it('is two chapters: the bug in seven beats, then the job in four', () => {
    expect(INTRO_CHAPTERS.map((c) => [c.number, c.id, c.title, c.beats.length])).toEqual([
      [1, 'bug', 'The bug', 7],
      [2, 'job', 'The job', 4],
    ]);
    expect(INTRO_BEATS.map((b) => b.id)).toEqual(['cells', 'rows', 'leak', 'refresh', 'flaw', 'hammer', 'matters', 'vendor', 'lab', 'contract', 'handler']);
    expect(INTRO_CHAPTERS.map((c) => c.menu)).toEqual(['What is Rowhammer?', 'The story so far']);
    expect(chaptersFor('all')).toHaveLength(2);
    expect(chaptersFor('bug').map((c) => c.id)).toEqual(['bug']);
    expect(chaptersFor('job').map((c) => c.id)).toEqual(['job']);
  });

  it('keeps every beat to a few short sentences', () => {
    for (const beat of INTRO_BEATS) {
      if (beat.id === 'handler') continue;
      expect(beat.text.length, beat.id).toBeGreaterThan(40);
      expect(beat.text.length, beat.id).toBeLessThanOrEqual(190);
      expect(sentences(beat.text), beat.id).toBeLessThanOrEqual(5);
      // Short ones: the longest is a single line of a paperback.
      for (const sentence of beat.text.split(/(?<=[.?!])\s+/)) expect(sentence.length, `${beat.id}: ${sentence}`).toBeLessThanOrEqual(90);
    }
  });

  it('describes every picture in words', () => {
    for (const beat of INTRO_BEATS) expect(beat.picture.length, beat.id).toBeGreaterThan(30);
  });

  it('tells the bug in a plain voice, with nobody from the story in it', () => {
    for (const beat of INTRO_CHAPTERS[0].beats) {
      expect(beat.text, beat.id).not.toMatch(new RegExp(`\\b(I|${HANDLER}|${VENDOR.mark}|${LAB.mark})\\b`));
    }
  });

  it('builds the bug one idea at a time, each on the one before', () => {
    const [cells, rows, leak, refresh, flaw, hammer, matters] = INTRO_CHAPTERS[0].beats.map((b) => b.text);
    expect(cells).toMatch(/^This is memory\./);
    expect(cells).toContain('Full means 1. Empty means 0.');
    // A row has to be opened before a refresh, a flaw or hammering can be explained with it.
    expect(rows).toContain('It opens the whole row');
    expect(leak).toMatch(/^Cells leak\./);
    expect(refresh).toContain('That is the refresh');
    expect(refresh).toContain('never stops');
    expect(flaw).toMatch(/^Here is the flaw\./);
    expect(flaw).toContain('opening a row');
    expect(flaw).toContain('leak a little faster');
    // Once is harmless, and the beat that says so is the one that goes on to say what is not.
    expect(hammer).toMatch(/^Once does nothing\./);
    expect(hammer).toContain('between two refreshes');
    expect(hammer).toContain('A 1 becomes a 0');
    expect(hammer).toContain('nobody opened that row');
    expect(hammer).toContain('That is hammering');
    // It ends by handing the row to the player.
    expect(hammer).toMatch(/Try it\.$/);
    for (const text of [cells, rows, leak]) expect(text).not.toMatch(/refresh|hammer/);
    expect(matters).toContain('turns a guest into an admin');
  });

  it('says what the sources say: flips shown in 2014, and still being fought', () => {
    const matters = INTRO_BEATS.find((b) => b.id === 'matters')!.text;
    // The flips were measured in 2014. The takeover came a year later, so the sentence must not date the exploit to 2014.
    expect(matters).toContain('Researchers showed the flips on ordinary computers in 2014');
    expect(matters).not.toMatch(/admin[^.]*2014|2014[^.]*admin/);
    expect(matters).toContain('patching ever since');
    expect(INTRO_TIMELINE.map((e) => e.year)).toEqual(['2014', '2015', '2020', '2025']);
  });

  it('flips a 1, so that a 1 becomes a 0 is what is shown', () => {
    expect(INTRO_BYTE).toHaveLength(8);
    expect(INTRO_BYTE[INTRO_FLIP_BIT]).toBe(1);
  });

  it('sets up the job: who makes the chips, who you work for, and what a contract is', () => {
    const [vendor, lab, contract, handler] = INTRO_CHAPTERS[1].beats;
    expect(vendor.text).toContain(VENDOR.full);
    expect(vendor.text).toContain('cannot be hammered');
    expect(vendor.text).toContain('"vault grade"');
    expect(lab.text).toContain(`${LAB.full} gets paid to check claims like that`);
    expect(lab.text).toContain('You work the bench');
    // You do not work for the vendor. Not yet.
    expect(lab.text).not.toMatch(/hired|work for/);
    expect(lab.text).not.toContain(VENDOR.mark);
    expect(contract.text).toContain('Every job is a contract');
    expect(contract.text).toContain('One lock bit');
    expect(contract.text).toContain('not allowed to open');
    expect(contract.text).toContain('the customer has their answer');
    expect(handler.text).toBe('');
  });

  it('hands the last beat to the handler, who signs off according to where the player is', () => {
    expect(INTRO_HANDLER.join(' ')).toBe(`I am ${HANDLER}. I pick the contracts and I do the talking. You do the hammering.`);
    expect(INTRO_SIGN_OFF.first).toBe(`Contract one is on the bench. A ${VENDOR.mark} TALC. They are very proud of it.`);
    expect(handlerLines(true, false).at(-1)).toBe(INTRO_SIGN_OFF.first);
    expect(INTRO_SIGN_OFF.first).toContain('Contract one is on the bench');
    expect(handlerLines(false, false).at(-1)).toBe(INTRO_SIGN_OFF.replay);
    // Once The Wall is settled the story has moved on, and a replay says so.
    expect(handlerLines(false, true).at(-1)).toContain(`Now ${VENDOR.mark} is the customer`);
  });

  it('keeps the handler free of contractions and everything free of long dashes', () => {
    const contraction = /\b(\w+n't|(I|you|we|they|he|she|it|that|there|what|who|let)'(s|re|ll|ve|d|m))\b/i;
    const spoken = [...INTRO_HANDLER, ...Object.values(INTRO_SIGN_OFF)];
    for (const line of spoken) expect(line, line).not.toMatch(contraction);
    const all = [...spoken, ...INTRO_CHAPTERS.flatMap((c) => [c.title, c.lead, c.menu]), ...INTRO_BEATS.flatMap((b) => [b.text, b.picture]), ...INTRO_TIMELINE.map((e) => e.label)];
    for (const line of all) expect(line, line).not.toMatch(DASHES);
  });
});

describe('the race against the refresh', () => {
  /** Press at a steady pace from `from` for `seconds`. Returns the time of the flip, or null. */
  function hammer(race: HammerRace, from: number, seconds: number, perSecond: number): number | null {
    for (let t = from; t < from + seconds; t += 1 / perSecond) {
      if (race.open(t) === 'flipped') return t;
    }
    return null;
  }

  it('is won by opening the row fast enough inside one window', () => {
    const race = new HammerRace(0);
    const at = hammer(race, 0.1, RACE.window - 0.2, 5);
    expect(at).not.toBeNull();
    expect(race.flippedAt).toBe(at);
    expect(race.opens).toHaveLength(RACE.need);
    expect(race.beaten).toBe(0);
    expect(race.leaked).toBe(1);
  });

  it('is lost to the refresh at a relaxed pace: the cell is filled back up', () => {
    const race = new HammerRace(0);
    expect(hammer(race, 0.1, RACE.window - 0.2, 2)).toBeNull();
    expect(race.leaked).toBeGreaterThan(0.4);
    expect(race.advance(RACE.window + 0.01)).toBe(1);
    expect(race.leaked).toBe(0);
    expect(race.beaten).toBe(1);
    expect(race.beatenAt).toBe(RACE.window);
    expect(race.before.leaked).toBeGreaterThan(0.4);
    expect(race.flippedAt).toBeNull();
  });

  it('gets easier every time the refresh wins, so nobody is stuck', () => {
    const race = new HammerRace(0);
    const needs = [race.need];
    // One press a second: far too slow at first.
    let flipped: number | null = null;
    for (let window = 0; window < 6 && flipped === null; window++) {
      flipped = hammer(race, window * RACE.window + 0.05, RACE.window - 0.1, 1);
      race.advance((window + 1) * RACE.window);
      needs.push(race.need);
    }
    expect(flipped).not.toBeNull();
    expect(needs.slice(0, 4)).toEqual([RACE.need, RACE.need - RACE.ease, RACE.need - 2 * RACE.ease, RACE.need - 3 * RACE.ease]);
    expect(Math.min(...needs)).toBe(RACE.minNeed);
    // The easiest it gets is one press a second.
    expect(RACE.minNeed / RACE.window).toBeLessThanOrEqual(1);
  });

  it('keeps refreshing while nothing is pressed, and that costs nothing', () => {
    const race = new HammerRace(10);
    expect(race.untilRefresh(11)).toBeCloseTo(RACE.window - 1);
    expect(race.advance(10 + RACE.window * 3 + 0.5)).toBe(3);
    expect(race.refreshes).toBe(3);
    expect(race.beaten).toBe(0);
    expect(race.need).toBe(RACE.need);
  });

  it('is over once the cell has flipped: the next refresh comes too late for it', () => {
    const race = new HammerRace(0);
    const at = hammer(race, 0.1, RACE.window - 0.2, 6)!;
    expect(race.open(at + 0.1)).toBe('over');
    race.advance(RACE.window * 2 + 0.1);
    expect(race.flippedAt).toBe(at);
    expect(race.leaked).toBe(1);
    expect(race.beaten).toBe(0);
    expect(race.opens).toHaveLength(RACE.need);
  });
});
