import { describe, expect, it } from 'vitest';
import { BAR, STEP } from './music';
import {
  CONTRACT_LAYERS,
  CONTRACT_SECTION_BARS,
  CONTRACT_VARIANTS,
  RESULT_HOLD,
  composeContractBar,
  contractChord,
  contractCycleBars,
  contractMix,
  type ContractEvent,
  type ContractVariant,
} from './contractMusic';

/** The contract music as a score: what is written, before anything makes a sound. */

const D2 = 73.416;
/** D natural minor, as semitones above D. The title theme is in the same key. */
const KEY = [0, 2, 3, 5, 7, 8, 10];
const pitchClass = (freq: number) => ((Math.round(12 * Math.log2(freq / D2)) % 12) + 12) % 12;
const bars = (variant: ContractVariant, from: number, count: number) => Array.from({ length: count }, (_, i) => composeContractBar(variant, from + i));
const of = <K extends ContractEvent['kind']>(events: ContractEvent[], kind: K) => events.filter((e): e is Extract<ContractEvent, { kind: K }> => e.kind === kind);
const shape = (events: ContractEvent[]) => of(events, 'pluck').map((e) => `${e.at.toFixed(3)}:${Math.round(e.freq)}`).join(' ');

describe('the contract score', () => {
  it('writes the same bar the same way every time', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const bar of [0, 5, 31, 64, 301]) expect(composeContractBar(variant, bar)).toEqual(composeContractBar(variant, bar));
    }
  });

  it('stays in the key of the title theme, so one can fade into the other', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const events of bars(variant, 0, contractCycleBars(variant))) {
        for (const e of events) {
          if (e.kind === 'tick') continue;
          expect(KEY, `${variant} ${e.kind} ${e.freq}`).toContain(pitchClass(e.freq));
        }
      }
    }
  });

  it('keeps every event inside its bar, on a known layer, at a sane level', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const events of bars(variant, 0, contractCycleBars(variant))) {
        for (const e of events) {
          expect(e.at).toBeGreaterThanOrEqual(0);
          expect(e.at).toBeLessThan(BAR);
          expect(CONTRACT_LAYERS).toContain(e.layer);
          expect(e.gain).toBeGreaterThan(0);
          expect(e.gain).toBeLessThanOrEqual(1.2);
        }
      }
    }
  });

  it('runs for minutes before its form comes round, and does not play it the same way twice', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const cycle = contractCycleBars(variant);
      expect(cycle % CONTRACT_SECTION_BARS).toBe(0);
      // Long enough that a player does not hear the join.
      expect(cycle * BAR).toBeGreaterThan(120);
      const first = bars(variant, 0, cycle).map(shape);
      const second = bars(variant, cycle, cycle).map(shape);
      expect(second, variant).not.toEqual(first);
      // Many different bars, not one bar on a loop.
      expect(new Set(first).size, variant).toBeGreaterThan(8);
      // And some of them leave the plucks out, so it breathes.
      expect(first.filter((s) => s === '').length, variant).toBeGreaterThan(2);
    }
  });

  it('holds a chord under every pair of bars, and always has a bass line and a clock ready for a run', () => {
    for (const variant of CONTRACT_VARIANTS) {
      bars(variant, 0, contractCycleBars(variant)).forEach((events, bar) => {
        expect(of(events, 'pad').length > 0, `${variant} bar ${bar}`).toBe(bar % 2 === 0);
        expect(of(events, 'bass').length, `${variant} bar ${bar}`).toBeGreaterThan(0);
        expect(of(events, 'tick').length, `${variant} bar ${bar}`).toBeGreaterThan(0);
      });
    }
  });

  it('gives Act 2 and The Wall scores of their own', () => {
    const whole = (variant: ContractVariant) => JSON.stringify(bars(variant, 0, 16));
    expect(whole('defend')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('defend'));
    // The Wall has no thirds: bare, cold chords.
    const names = new Set(Array.from({ length: contractCycleBars('wall') }, (_, bar) => contractChord('wall', bar).name));
    for (const name of names) expect(name).toMatch(/sus/);
    // Defending is steadier: every note lands on the beat. Attacking pushes across it.
    const offBeat = (variant: ContractVariant) =>
      bars(variant, 0, contractCycleBars(variant))
        .flatMap((e) => [...of(e, 'pluck'), ...of(e, 'bass')])
        .filter((e) => Math.abs(e.at / (STEP * 4) - Math.round(e.at / (STEP * 4))) > 1e-6).length;
    expect(offBeat('defend')).toBe(0);
    expect(offBeat('attack')).toBeGreaterThan(20);
    // The Wall is the emptiest of the three.
    const plucks = (variant: ContractVariant) => bars(variant, 0, contractCycleBars(variant)).reduce((n, e) => n + of(e, 'pluck').length, 0) / contractCycleBars(variant);
    expect(plucks('wall')).toBeLessThan(plucks('attack') / 2);
    expect(plucks('wall')).toBeLessThan(plucks('defend') / 2);
  });
});

describe('the contract mix', () => {
  it('is a calm bed while a pattern is planned: no bass, no tension', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const mix = contractMix('planning', 0.9, variant);
      expect(mix.layers.benchPad).toBeGreaterThan(0);
      expect(mix.layers.benchPulse).toBeGreaterThan(0);
      expect(mix.layers.benchBass).toBe(0);
      expect(mix.layers.benchTension).toBe(0);
      expect(mix.edge).toBe(0);
    }
  });

  it('brings the tension in with a run, and tightens as the lock bit leaks', () => {
    for (const variant of CONTRACT_VARIANTS) {
      let last = contractMix('running', 0, variant);
      expect(last.layers.benchTension).toBeGreaterThan(0);
      expect(last.layers.benchBass).toBeGreaterThan(0);
      for (const x of [0.2, 0.4, 0.6, 0.8, 1]) {
        const mix = contractMix('running', x, variant);
        expect(mix.layers.benchTension).toBeGreaterThan(last.layers.benchTension);
        expect(mix.layers.benchBass).toBeGreaterThan(last.layers.benchBass);
        expect(mix.cutoff).toBeGreaterThan(last.cutoff);
        expect(mix.tremolo).toBeGreaterThan(last.tremolo);
        expect(mix.level).toBeGreaterThanOrEqual(last.level);
        last = mix;
      }
      // The dissonant edge is kept for the last stretch.
      expect(contractMix('running', 0.5, variant).edge).toBe(0);
      expect(contractMix('running', 1, variant).edge).toBeGreaterThan(0.5);
    }
  });

  it('relaxes again when a refresh fills the lock bit back up', () => {
    const tight = contractMix('running', 0.9, 'attack');
    const relaxed = contractMix('running', 0, 'attack');
    expect(relaxed.layers.benchTension).toBeLessThan(tight.layers.benchTension / 4);
    expect(relaxed.cutoff).toBeLessThan(tight.cutoff);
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
    expect(paused.layers.benchBass).toBe(0);
    expect(paused.layers.benchPulse).toBeLessThan(planning.layers.benchPulse);
  });

  it('lets go of the tension on a win and drops out on a fail', () => {
    const won = contractMix('won', 1, 'attack');
    expect(won.layers.benchTension).toBe(0);
    expect(won.layers.benchBass).toBe(0);
    expect(won.layers.benchResolve).toBe(1);
    const failed = contractMix('failed', 1, 'attack');
    expect(failed.layers.benchPad + failed.layers.benchPulse + failed.layers.benchBass + failed.layers.benchTension).toBe(0);
    // Both give the stings a few seconds before the bed comes back.
    expect(RESULT_HOLD.won).toBeGreaterThan(2);
    expect(RESULT_HOLD.failed).toBeGreaterThan(2);
  });

  it('copes with a nonsense intensity', () => {
    expect(contractMix('running', Number.NaN, 'attack')).toEqual(contractMix('running', 0, 'attack'));
    expect(contractMix('running', 7, 'attack')).toEqual(contractMix('running', 1, 'attack'));
    expect(contractMix('running', -2, 'attack')).toEqual(contractMix('running', 0, 'attack'));
  });
});
