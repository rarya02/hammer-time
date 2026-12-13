import { describe, expect, it } from 'vitest';
import { BAR, CYCLE_BARS, SECTION_BARS, STEP, WINDOW_BARS, composeBar, degreeFreq, type MusicEvent } from './music';

const bars = (from: number, count: number) => Array.from({ length: count }, (_, i) => composeBar(from + i));
const of = <K extends MusicEvent['kind']>(events: MusicEvent[], kind: K) =>
  events.filter((e): e is Extract<MusicEvent, { kind: K }> => e.kind === kind);

/** The pitch class of a frequency, as semitones above D. */
const pitchClass = (f: number) => ((Math.round(12 * Math.log2(f / 293.665)) % 12) + 12) % 12;
const D_MINOR = new Set([0, 2, 3, 5, 7, 8, 10]);

describe('the title theme', () => {
  it('is the same every time it is asked for the same bar', () => {
    for (const bar of [0, 3, 17, 64, 200]) expect(composeBar(bar)).toEqual(composeBar(bar));
  });

  it('stays in D minor, in a register that sits above the drone and below a whistle', () => {
    expect(pitchClass(degreeFreq(0))).toBe(0);
    for (const events of bars(0, CYCLE_BARS * 3)) {
      for (const n of of(events, 'note')) {
        expect(D_MINOR.has(pitchClass(n.freq)), `${n.freq} Hz`).toBe(true);
        expect(n.freq).toBeGreaterThan(200);
        expect(n.freq).toBeLessThan(800);
      }
      for (const p of of(events, 'pad')) expect(D_MINOR.has(pitchClass(p.freq)), `${p.freq} Hz`).toBe(true);
    }
  });

  it('keeps the melody sparse: never more than four notes in a bar, and whole sections with none', () => {
    const cycle = bars(0, CYCLE_BARS);
    for (const events of cycle) expect(of(events, 'note').length).toBeLessThanOrEqual(4);
    const perSection = Array.from({ length: CYCLE_BARS / SECTION_BARS }, (_, s) =>
      cycle.slice(s * SECTION_BARS, (s + 1) * SECTION_BARS).reduce((n, e) => n + of(e, 'note').length, 0),
    );
    expect(perSection.filter((n) => n === 0).length).toBeGreaterThanOrEqual(2);
    expect(perSection.filter((n) => n > 0).length).toBeGreaterThanOrEqual(5);
  });

  it('runs for minutes before its shape repeats, and comes back with different notes', () => {
    expect(CYCLE_BARS * BAR).toBeGreaterThan(240);
    const melody = (from: number) => JSON.stringify(bars(from, CYCLE_BARS).map((e) => of(e, 'note').map((n) => [n.at, Math.round(n.freq)])));
    const first = melody(0);
    expect(melody(CYCLE_BARS)).not.toBe(first);
    expect(melody(CYCLE_BARS * 2)).not.toBe(first);
    // No two sections in a row carry the same melody, unless both are silent.
    const sections = Array.from({ length: 24 }, (_, s) => bars(s * SECTION_BARS, SECTION_BARS).map((e) => of(e, 'note').map((n) => [n.at, Math.round(n.freq)])));
    for (let i = 1; i < sections.length; i++) {
      if (sections[i].flat().length === 0) continue;
      expect(JSON.stringify(sections[i])).not.toBe(JSON.stringify(sections[i - 1]));
    }
  });

  it('ticks like the chip: strikes climb through a 64 step window, and a sweep closes it', () => {
    expect(WINDOW_BARS * 16).toBe(64);
    let sweeps = 0;
    for (let bar = 0; bar < CYCLE_BARS; bar++) {
      const events = composeBar(bar);
      const ticks = of(events, 'tick');
      for (const t of ticks) {
        expect(t.drain).toBeGreaterThanOrEqual(0);
        expect(t.drain).toBeLessThan(1);
        // Within a bar, later strikes are further through the window.
        expect(t.drain).toBeCloseTo(((bar % WINDOW_BARS) * 16 + t.at / STEP) / 64, 5);
      }
      const sweep = of(events, 'sweep');
      if (sweep.length) {
        sweeps++;
        expect(bar % WINDOW_BARS).toBe(WINDOW_BARS - 1);
        // Nothing strikes while the refresh is sweeping.
        for (const t of ticks) expect(t.at).toBeLessThan(sweep[0].at);
        expect(sweep[0].at + sweep[0].dur).toBeCloseTo(BAR, 5);
      }
    }
    expect(sweeps).toBeGreaterThan(8);
  });

  it('opens on the drone and pad alone, and gives the tick a rest in the middle of the cycle', () => {
    for (const events of bars(0, 2)) {
      expect(of(events, 'tick')).toHaveLength(0);
      expect(of(events, 'note')).toHaveLength(0);
    }
    expect(of(composeBar(0), 'pad').length).toBeGreaterThanOrEqual(3);
    const quiet = bars(4 * SECTION_BARS, SECTION_BARS);
    for (const events of quiet) expect(of(events, 'tick')).toHaveLength(0);
    // Every bar steers the drone, and a new chord arrives every other bar.
    for (let bar = 0; bar < 16; bar++) {
      expect(of(composeBar(bar), 'drone')).toHaveLength(1);
      expect(of(composeBar(bar), 'pad').length > 0).toBe(bar % 2 === 0);
    }
  });
});
