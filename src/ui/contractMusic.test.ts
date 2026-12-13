import { describe, expect, it } from 'vitest';
import {
  CONTRACT_BAR,
  CONTRACT_LAYERS,
  CONTRACT_SECTION_BARS,
  CONTRACT_STEP,
  CONTRACT_THEME,
  CONTRACT_VARIANTS,
  RESULT_HOLD,
  composeContractBar,
  contractChord,
  contractCycleBars,
  contractMix,
  contractPhrases,
  type ContractEvent,
  type ContractVariant,
} from './contractMusic';
import { BAR, CYCLE_BARS, MUSIC_LAYERS, STEP, TITLE_THEME, composeBar, type MusicEvent } from './music';
import { MIX } from './sound';

/** The contract music as a score: what is written, before anything makes a sound. */

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Which of the twelve notes a frequency is, whatever its octave. */
const noteOf = (freq: number) => NAMES[((Math.round(12 * Math.log2(freq / 261.626)) % 12) + 12) % 12];
/** E natural minor. */
const KEY = ['E', 'F#', 'G', 'A', 'B', 'C', 'D'];
const bars = (variant: ContractVariant, from: number, count: number) => Array.from({ length: count }, (_, i) => composeContractBar(variant, from + i));
const cycle = (variant: ContractVariant) => bars(variant, 0, contractCycleBars(variant));
const of = <K extends ContractEvent['kind']>(events: ContractEvent[], kind: K) => events.filter((e): e is Extract<ContractEvent, { kind: K }> => e.kind === kind);
const shape = (events: ContractEvent[]) => of(events, 'lead').map((e) => `${e.at.toFixed(3)}:${Math.round(e.freq)}`).join(' ');
const step = (e: { at: number }) => e.at / CONTRACT_STEP;
const onGrid = (e: { at: number }, every: number) => Math.abs(step(e) / every - Math.round(step(e) / every)) < 1e-6;
/** The notes a run adds are marked. The rest is what a player hears while planning. */
const planned = (events: ContractEvent[]) => events.filter((e) => e.layer !== 'benchKick' && e.layer !== 'benchTension' && !('run' in e && e.run));

/** Every pitched note in a stretch of the title theme. */
const titleNotes = (events: MusicEvent[]) => events.flatMap((e) => (e.kind === 'pad' || e.kind === 'note' ? [e.freq] : []));
/** Every pitched note in a stretch of the contract music, leaving out the note that is off on purpose. */
const contractNotes = (events: ContractEvent[]) => events.flatMap((e) => (e.kind === 'bass' || e.kind === 'lead' || (e.kind === 'pulse' && !e.edge) ? [e.freq] : []));
/** The note heard most. */
const commonest = (freqs: number[]) => {
  const count = new Map<string, number>();
  for (const f of freqs) count.set(noteOf(f), (count.get(noteOf(f)) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
};
/** A melody as the steps between its notes, in semitones: the same tune in any key reads the same. */
const contour = (freqs: number[]) => freqs.slice(1).map((f, i) => Math.round(12 * Math.log2(f / freqs[i])));

describe('the title theme and the contract theme are two different pieces', () => {
  const title = Array.from({ length: CYCLE_BARS }, (_, bar) => composeBar(bar));
  const contract = cycle('attack');

  it('differs in tempo: the contract theme is much faster', () => {
    expect(TITLE_THEME.bpm).toBeCloseTo(60 / (STEP * 4));
    expect(CONTRACT_THEME.bpm).toBeCloseTo(60 / (CONTRACT_STEP * 4));
    expect(CONTRACT_THEME.bpm).toBeGreaterThan(110);
    expect(CONTRACT_THEME.bpm / TITLE_THEME.bpm).toBeGreaterThan(1.8);
    // A bar of one is not a bar of the other, so they cannot share a grid.
    expect(CONTRACT_BAR).toBeLessThan(BAR / 1.8);
  });

  it('differs in key: another home note and another set of notes', () => {
    expect(CONTRACT_THEME.tonic).not.toBe(TITLE_THEME.tonic);
    // What is declared is what is written.
    expect(commonest(title.flatMap(titleNotes))).toBe(TITLE_THEME.tonic);
    expect(commonest(contract.flatMap(contractNotes))).toBe(CONTRACT_THEME.tonic);
    const titleSet = new Set(title.flatMap(titleNotes).map(noteOf));
    const contractSet = new Set(contract.flatMap(contractNotes).map(noteOf));
    // Each has notes the other never plays.
    expect([...contractSet].filter((n) => !titleSet.has(n)).length).toBeGreaterThanOrEqual(2);
    expect([...titleSet].filter((n) => !contractSet.has(n)).length).toBeGreaterThanOrEqual(2);
    // The bass under each piece sits on its own home note.
    expect(noteOf(of(contract[0], 'bass')[0].freq)).toBe('E');
  });

  it('differs in instruments: nothing in one is in the other', () => {
    expect(CONTRACT_THEME.instruments.filter((i) => (TITLE_THEME.instruments as readonly string[]).includes(i))).toEqual([]);
    const titleKinds = new Set(title.flat().map((e) => e.kind as string));
    const contractKinds = new Set(contract.flat().map((e) => e.kind as string));
    expect([...contractKinds].filter((k) => titleKinds.has(k))).toEqual([]);
    expect(CONTRACT_LAYERS.filter((l) => (MUSIC_LAYERS as readonly string[]).includes(l))).toEqual([]);
    // The theme is a drone and held chords. The contract music has neither: every note in it is short.
    expect(titleKinds.has('drone')).toBe(true);
    expect(titleKinds.has('pad')).toBe(true);
    expect(Math.max(...contract.flatMap((b) => of(b, 'bass')).map((e) => e.dur))).toBeLessThan(0.5);
    expect(Math.min(...title.flat().flatMap((e) => (e.kind === 'pad' ? [e.dur] : [])))).toBeGreaterThan(4);
    // And it has what the theme has none of: a kick on every beat, a sequenced bass, clicks and a plucked lead.
    for (const kind of ['bass', 'kick', 'click', 'lead']) expect(contractKinds.has(kind), kind).toBe(true);
  });

  it('shares no melody: no run of four notes in the lead follows the theme', () => {
    // The theme's melody, phrase by phrase, as it is heard through a whole cycle.
    const themePhrases: number[][] = [];
    for (let bar = 0; bar < CYCLE_BARS; bar += 2) {
      const notes = [...title[bar], ...title[bar + 1]].flatMap((e) => (e.kind === 'note' ? [e.freq] : []));
      if (notes.length >= 4) themePhrases.push(contour(notes));
    }
    expect(themePhrases.length).toBeGreaterThan(4);
    const runs = (c: number[]) => Array.from({ length: Math.max(0, c.length - 2) }, (_, i) => c.slice(i, i + 3).join(','));
    const themeRuns = new Set(themePhrases.flatMap(runs));
    for (const variant of CONTRACT_VARIANTS) {
      for (const phrase of contractPhrases(variant)) {
        for (const run of runs(contour(phrase))) expect(themeRuns.has(run), `${variant}: ${run}`).toBe(false);
      }
    }
  });

  it('has a level in the mixer for every layer of both', () => {
    for (const layer of [...MUSIC_LAYERS, ...CONTRACT_LAYERS]) expect(MIX[layer], layer).toBeGreaterThan(0);
  });
});

describe('the contract score', () => {
  it('writes the same bar the same way every time', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const bar of [0, 5, 31, 64, 301]) expect(composeContractBar(variant, bar)).toEqual(composeContractBar(variant, bar));
    }
  });

  it('stays in its key, apart from the one note that is off on purpose', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const events of cycle(variant)) {
        for (const f of contractNotes(events)) expect(KEY, `${variant} ${f}`).toContain(noteOf(f));
      }
    }
    // Near the flip a note grinds against the blip of the tension: a step off, never the same note.
    for (const variant of CONTRACT_VARIANTS) {
      const pulses = of(composeContractBar(variant, 0), 'pulse');
      const blip = pulses.find((e) => !e.edge)!.freq;
      const grind = pulses.find((e) => e.edge)!.freq;
      const apart = Math.round(12 * Math.log2(grind / blip));
      expect(apart, variant).toBe(variant === 'defend' ? 2 : 1);
    }
  });

  it('keeps every event inside its bar, on a known layer, on a sixteenth, at a sane level', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const events of cycle(variant)) {
        for (const e of events) {
          expect(e.at).toBeGreaterThanOrEqual(0);
          expect(e.at).toBeLessThan(CONTRACT_BAR);
          expect(onGrid(e, 1), `${variant} ${e.kind} ${e.at}`).toBe(true);
          expect(CONTRACT_LAYERS).toContain(e.layer);
          expect(e.gain).toBeGreaterThan(0);
          expect(e.gain).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('has a clear beat: a kick in every bar, on the beat, and a bass line that never rests', () => {
    for (const variant of CONTRACT_VARIANTS) {
      cycle(variant).forEach((events, bar) => {
        const kicks = of(events, 'kick');
        expect(kicks.length, `${variant} bar ${bar}`).toBeGreaterThan(0);
        expect(step(kicks[0]), `${variant} bar ${bar}`).toBe(0);
        expect(of(events, 'bass').length, `${variant} bar ${bar}`).toBeGreaterThanOrEqual(2);
        expect(of(events, 'click').length, `${variant} bar ${bar}`).toBeGreaterThan(0);
        // The first bass note of a bar is the chord's own, so the harmony is never in doubt.
        expect(of(events, 'bass')[0].freq).toBeCloseTo(contractChord(variant, bar).root);
      });
    }
    // Act 1 and Act 2 have a kick on all four beats.
    for (const variant of ['attack', 'defend'] as const) expect(of(composeContractBar(variant, 0), 'kick').map(step)).toEqual([0, 4, 8, 12]);
  });

  it('is lighter while planning: fewer bass notes and clicks than a run, and they are still there', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const events of cycle(variant)) {
        const light = planned(events);
        expect(of(light, 'bass').length, variant).toBeGreaterThan(0);
        expect(of(light, 'bass').length, variant).toBeLessThan(of(events, 'bass').length);
        expect(of(light, 'click').length, variant).toBeGreaterThan(0);
        expect(of(light, 'click').length, variant).toBeLessThan(of(events, 'click').length);
        // The first note of the bar is always one of them, so the two versions are the same line.
        expect(of(light, 'bass')[0].at).toBe(0);
      }
    }
  });

  it('runs for minutes before its form comes round, and does not play it the same way twice', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const length = contractCycleBars(variant);
      expect(length % CONTRACT_SECTION_BARS).toBe(0);
      // Long enough that a player does not hear the join.
      expect(length * CONTRACT_BAR).toBeGreaterThan(120);
      const first = bars(variant, 0, length).map(shape);
      const second = bars(variant, length, length).map(shape);
      expect(second, variant).not.toEqual(first);
      // Many different bars, not one bar on a loop.
      expect(new Set(first).size, variant).toBeGreaterThan(8);
      // And some of them leave the lead out, so it breathes.
      expect(first.filter((s) => s === '').length, variant).toBeGreaterThan(8);
      // The bass line changes from bar to bar as well.
      const lines = new Set(bars(variant, 0, length).map((b) => of(b, 'bass').map((e) => `${step(e)}:${Math.round(e.freq)}`).join(' ')));
      expect(lines.size, variant).toBeGreaterThan(6);
    }
  });

  it('gives Act 2 and The Wall variations of their own on the one track', () => {
    const whole = (variant: ContractVariant) => JSON.stringify(bars(variant, 0, 16));
    expect(whole('defend')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('defend'));
    // Defending is steadier: every note is on the beat or halfway between two. Attacking pushes across it.
    const offBeat = (variant: ContractVariant) =>
      cycle(variant)
        .flatMap((e) => [...of(e, 'lead'), ...of(e, 'bass'), ...of(e, 'click'), ...of(e, 'kick')])
        .filter((e) => !onGrid(e, 2)).length;
    expect(offBeat('defend')).toBe(0);
    expect(offBeat('attack')).toBeGreaterThan(100);
    // The Wall has no thirds: bare, cold chords.
    const names = new Set(Array.from({ length: contractCycleBars('wall') }, (_, bar) => contractChord('wall', bar).name));
    for (const name of names) expect(name).toMatch(/5$/);
    // And it is the emptiest of the three.
    const count = (variant: ContractVariant) => cycle(variant).reduce((n, e) => n + of(e, 'lead').length + of(e, 'bass').length + of(e, 'kick').length, 0);
    expect(count('wall')).toBeLessThan(count('attack') / 2);
    expect(count('wall')).toBeLessThan(count('defend') / 2);
  });
});

describe('the contract mix', () => {
  it('is light while a pattern is planned: no kick, no tension, none of the notes of a run', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const mix = contractMix('planning', 0.9, variant);
      expect(mix.layers.benchBass).toBeGreaterThan(0);
      expect(mix.layers.benchClick).toBeGreaterThan(0);
      expect(mix.layers.benchLead).toBeGreaterThan(0);
      expect(mix.layers.benchKick).toBe(0);
      expect(mix.layers.benchTension).toBe(0);
      expect(mix.run).toBe(0);
      expect(mix.edge).toBe(0);
    }
  });

  it('is fuller during a run, and tightens as the lock bit leaks', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const planning = contractMix('planning', 0, variant);
      let last = contractMix('running', 0, variant);
      expect(last.run).toBe(1);
      expect(last.layers.benchKick).toBeGreaterThan(0);
      expect(last.layers.benchTension).toBeGreaterThan(0);
      expect(last.layers.benchBass).toBeGreaterThan(planning.layers.benchBass);
      expect(last.layers.benchClick).toBeGreaterThan(planning.layers.benchClick);
      expect(last.level).toBeGreaterThan(planning.level);
      expect(last.cutoff).toBeGreaterThan(planning.cutoff);
      for (const x of [0.2, 0.4, 0.6, 0.8, 1]) {
        const mix = contractMix('running', x, variant);
        expect(mix.layers.benchTension).toBeGreaterThan(last.layers.benchTension);
        expect(mix.bright).toBeGreaterThan(last.bright);
        expect(mix.cutoff).toBeGreaterThan(last.cutoff);
        expect(mix.level).toBeGreaterThan(last.level);
        expect(mix.layers.benchKick).toBeGreaterThanOrEqual(last.layers.benchKick);
        last = mix;
      }
      // The grinding note is kept for the last stretch.
      expect(contractMix('running', 0.5, variant).edge).toBe(0);
      expect(contractMix('running', 1, variant).edge).toBeGreaterThan(0.5);
    }
  });

  it('relaxes again when a refresh fills the lock bit back up', () => {
    const tight = contractMix('running', 0.9, 'attack');
    const relaxed = contractMix('running', 0, 'attack');
    expect(relaxed.layers.benchTension).toBeLessThan(tight.layers.benchTension / 4);
    expect(relaxed.cutoff).toBeLessThan(tight.cutoff);
    expect(relaxed.bright).toBe(0);
    expect(relaxed.edge).toBe(0);
  });

  it('presses less when defending, and less again on The Wall', () => {
    const at = (variant: ContractVariant) => contractMix('running', 1, variant);
    expect(at('defend').layers.benchTension).toBeLessThan(at('attack').layers.benchTension);
    expect(at('wall').layers.benchTension).toBeLessThan(at('defend').layers.benchTension);
    expect(at('defend').edge).toBeLessThan(at('attack').edge);
  });

  it('thins to a quiet, muffled version while paused', () => {
    const planning = contractMix('planning', 0, 'attack');
    const paused = contractMix('paused', 0.8, 'attack');
    expect(paused.level).toBeLessThan(planning.level * 0.6);
    expect(paused.cutoff).toBeLessThan(planning.cutoff / 3);
    expect(paused.layers.benchTension).toBe(0);
    expect(paused.layers.benchKick).toBe(0);
    expect(paused.run).toBe(0);
    expect(paused.layers.benchLead).toBeLessThan(planning.layers.benchLead);
    expect(paused.layers.benchClick).toBeLessThan(planning.layers.benchClick);
  });

  it('stops the beat on a win and on a fail, and leaves the ending to be heard', () => {
    for (const phase of ['won', 'failed'] as const) {
      const mix = contractMix(phase, 1, 'attack');
      expect(mix.layers.benchBass + mix.layers.benchKick + mix.layers.benchClick + mix.layers.benchLead + mix.layers.benchTension).toBe(0);
      expect(mix.layers.benchResolve).toBe(1);
      expect(mix.run).toBe(0);
      // A few seconds for the stings before the planning version comes back.
      expect(RESULT_HOLD[phase]).toBeGreaterThan(2);
    }
  });

  it('copes with a nonsense intensity', () => {
    expect(contractMix('running', Number.NaN, 'attack')).toEqual(contractMix('running', 0, 'attack'));
    expect(contractMix('running', 7, 'attack')).toEqual(contractMix('running', 1, 'attack'));
    expect(contractMix('running', -2, 'attack')).toEqual(contractMix('running', 0, 'attack'));
  });
});
