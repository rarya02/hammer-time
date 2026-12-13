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
  contractNod,
  contractPhrases,
  type ContractEvent,
  type ContractVariant,
} from './contractMusic';
import { BAR, CYCLE_BARS, MUSIC_LAYERS, STEP, TITLE_THEME, composeBar, titlePhrases, type MusicEvent } from './music';
import { CROSSFADE, MIX, fadeCurve, fadeReached } from './sound';

/** The contract music as a score: what is written, before anything makes a sound. */

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Which of the twelve notes a frequency is, whatever its octave. */
const noteOf = (freq: number) => NAMES[((Math.round(12 * Math.log2(freq / 261.626)) % 12) + 12) % 12];
/** The seven notes of a natural minor key, from its home note. */
const minorKey = (tonic: string) => [0, 2, 3, 5, 7, 8, 10].map((s) => NAMES[(NAMES.indexOf(tonic) + s) % 12]);
const KEY = minorKey('A');
const bars = (variant: ContractVariant, from: number, count: number) => Array.from({ length: count }, (_, i) => composeContractBar(variant, from + i));
const cycle = (variant: ContractVariant) => bars(variant, 0, contractCycleBars(variant));
const of = <K extends ContractEvent['kind']>(events: ContractEvent[], kind: K) => events.filter((e): e is Extract<ContractEvent, { kind: K }> => e.kind === kind);
const shape = (events: ContractEvent[]) => of(events, 'note').map((e) => `${e.at.toFixed(3)}:${Math.round(e.freq)}`).join(' ');
const step = (e: { at: number }) => Math.round(e.at / CONTRACT_STEP);
const onGrid = (e: { at: number }, every: number) => Math.abs(e.at / CONTRACT_STEP / every - Math.round(e.at / CONTRACT_STEP / every)) < 1e-6;
/** What is written for a bar less what only a run lets through: this is what a player hears while planning. */
const planned = (events: ContractEvent[]) => events.filter((e) => !(e.kind === 'tick' && e.tier > 0) && !(e.kind === 'pad' && e.run));

/** Every pitched note in a stretch of either piece. */
const pitched = (events: (MusicEvent | ContractEvent)[]) => events.flatMap((e) => (e.kind === 'pad' || e.kind === 'note' ? [e.freq] : []));
/** The note heard most. */
const commonest = (freqs: number[]) => {
  const count = new Map<string, number>();
  for (const f of freqs) count.set(noteOf(f), (count.get(noteOf(f)) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
};
/** A melody as the steps between its notes, in semitones: the same tune in any key reads the same. */
const contour = (freqs: number[]) => freqs.slice(1).map((f, i) => Math.round(12 * Math.log2(f / freqs[i])));
/** Every stretch of four notes in a melody, as three steps. */
const runs = (c: number[]) => Array.from({ length: Math.max(0, c.length - 2) }, (_, i) => c.slice(i, i + 3).join(','));

describe('the title theme and the contract theme: one soundtrack, two pieces', () => {
  const title = Array.from({ length: CYCLE_BARS }, (_, bar) => composeBar(bar));
  const contract = cycle('attack');
  /** The title's melody as it is first heard: the notes of its first phrase. */
  const titleOpening = () => {
    for (let bar = 0; bar < CYCLE_BARS; bar += 2) {
      const notes = [...title[bar], ...title[bar + 1]].flatMap((e) => (e.kind === 'note' ? [e.freq] : []));
      if (notes.length) return notes;
    }
    return [];
  };

  it('differs in tempo: the contract theme moves at a moderate pace, the title drifts', () => {
    expect(TITLE_THEME.bpm).toBeCloseTo(60 / (STEP * 4));
    expect(CONTRACT_THEME.bpm).toBeCloseTo(60 / (CONTRACT_STEP * 4));
    expect(CONTRACT_THEME.bpm).toBeGreaterThanOrEqual(80);
    expect(CONTRACT_THEME.bpm).toBeLessThanOrEqual(90);
    expect(TITLE_THEME.bpm).toBeLessThan(60);
    // Far enough apart to be heard as another pace, and not one at double the other.
    expect(CONTRACT_THEME.bpm / TITLE_THEME.bpm).toBeGreaterThan(1.3);
    expect(CONTRACT_THEME.bpm / TITLE_THEME.bpm).toBeLessThan(1.8);
    expect(CONTRACT_BAR).toBeLessThan(BAR / 1.3);
  });

  it('is in a related key: a fifth away, with six of its seven notes in common', () => {
    expect(CONTRACT_THEME.tonic).not.toBe(TITLE_THEME.tonic);
    expect(CONTRACT_THEME.mode).toBe(TITLE_THEME.mode);
    // The home note of one is the fifth of the other.
    expect((NAMES.indexOf(CONTRACT_THEME.tonic) - NAMES.indexOf(TITLE_THEME.tonic) + 12) % 12).toBe(7);
    // What is declared is what is written.
    expect(commonest(title.flatMap(pitched))).toBe(TITLE_THEME.tonic);
    expect(commonest(contract.flatMap(pitched))).toBe(CONTRACT_THEME.tonic);
    expect(commonest(cycle('wall').flatMap(pitched))).toBe(CONTRACT_THEME.tonic);
    const titleSet = new Set(title.flatMap(pitched).map(noteOf));
    const contractSet = new Set(contract.flatMap(pitched).map(noteOf));
    expect([...titleSet].sort()).toEqual([...minorKey(TITLE_THEME.tonic)].sort());
    expect([...contractSet].sort()).toEqual([...minorKey(CONTRACT_THEME.tonic)].sort());
    // Related, and not the same: one note of each is not in the other.
    expect([...contractSet].filter((n) => titleSet.has(n))).toHaveLength(6);
    expect([...contractSet].filter((n) => !titleSet.has(n))).toEqual(['B']);
    expect([...titleSet].filter((n) => !contractSet.has(n))).toEqual(['A#']);
  });

  it('is played on the same instruments, with no drums and no sequenced bass', () => {
    expect([...CONTRACT_THEME.instruments]).toEqual([...TITLE_THEME.instruments]);
    const titleKinds = new Set(title.flat().map((e) => e.kind as string));
    for (const variant of CONTRACT_VARIANTS) {
      const kinds = new Set(cycle(variant).flat().map((e) => e.kind as string));
      // Nothing the title does not have.
      for (const kind of kinds) expect(titleKinds.has(kind), `${variant} ${kind}`).toBe(true);
      expect([...kinds].sort()).toEqual(['drone', 'note', 'pad', 'tick']);
    }
    // The same kind of chord: swelled in and held for two bars.
    for (const e of contract.flatMap((b) => of(b, 'pad'))) expect(e.dur).toBeCloseTo(CONTRACT_BAR * 2);
    // Each has its own layers in the mixer.
    expect(CONTRACT_LAYERS.filter((l) => (MUSIC_LAYERS as readonly string[]).includes(l))).toEqual([]);
  });

  it('differs in melody: no stretch of four notes in one follows the other, in any key', () => {
    const theme = titlePhrases().map(contour);
    expect(theme.length).toBeGreaterThan(15);
    const themeRuns = new Set(theme.flatMap(runs));
    expect(themeRuns.size).toBeGreaterThan(5);
    const themeWhole = new Set(theme.map((c) => c.join(',')));
    for (const variant of CONTRACT_VARIANTS) {
      const phrases = contractPhrases(variant);
      expect(phrases.length, variant).toBeGreaterThan(8);
      for (const phrase of phrases) {
        const c = contour(phrase);
        for (const run of runs(c)) expect(themeRuns.has(run), `${variant}: ${run}`).toBe(false);
        // And no phrase is one of the title's from end to end.
        expect(themeWhole.has(c.join(',')), `${variant}: ${c.join(',')}`).toBe(false);
      }
    }
  });

  it('has a way of moving of its own: it strikes a note again, which the title never does', () => {
    const repeats = (phrase: number[]) => contour(phrase).includes(0);
    expect(titlePhrases().filter(repeats)).toEqual([]);
    for (const variant of CONTRACT_VARIANTS) {
      const phrases = contractPhrases(variant);
      expect(phrases.filter(repeats).length / phrases.length, variant).toBeGreaterThan(0.5);
    }
  });

  it('nods to the title once: its first three notes, a fifth up, and then it goes its own way', () => {
    const opening = contour(titleOpening()).slice(0, 2);
    expect(opening).toHaveLength(2);
    const nod = contractNod();
    expect(contour(nod).slice(0, 2)).toEqual(opening);
    // The same three notes moved from D to A.
    expect(nod.slice(0, 3).map(noteOf)).toEqual(titleOpening().slice(0, 3).map((f) => noteOf(f * 2 ** (7 / 12))));
    // After them it does what the title never does.
    expect(contour(nod)).toContain(0);
    expect(nod.length).toBeGreaterThan(3);

    // No other phrase of any variant opens that way.
    const opensLikeTitle = (phrase: number[]) => contour(phrase).slice(0, 2).join(',') === opening.join(',');
    expect(contractPhrases('attack').filter(opensLikeTitle)).toEqual([nod]);
    expect(contractPhrases('defend').filter(opensLikeTitle)).toEqual([]);
    expect(contractPhrases('wall').filter(opensLikeTitle)).toEqual([]);

    // And it is heard once each time round the form, in the same place.
    const heard = (from: number) => {
      const at: number[] = [];
      const length = contractCycleBars('attack');
      for (let bar = from; bar < from + length; bar += 2) {
        const notes = [...composeContractBar('attack', bar), ...composeContractBar('attack', bar + 1)].flatMap((e) => (e.kind === 'note' ? [e.freq] : []));
        if (notes.length === nod.length && notes.every((f, i) => Math.abs(f - nod[i]) < 0.01)) at.push(bar - from);
      }
      return at;
    };
    expect(heard(0)).toHaveLength(1);
    expect(heard(contractCycleBars('attack'))).toEqual(heard(0));
  });

  it('has a level in the mixer for every layer of both', () => {
    for (const layer of [...MUSIC_LAYERS, ...CONTRACT_LAYERS]) expect(MIX[layer], layer).toBeGreaterThan(0);
  });
});

describe('the crossfade between the two', () => {
  it('is equal power: the two curves always add up to the same loudness', () => {
    const up = fadeCurve('in');
    const down = fadeCurve('out');
    expect(up).toHaveLength(down.length);
    expect(up[0]).toBeCloseTo(0);
    expect(up[up.length - 1]).toBeCloseTo(1);
    expect(down[0]).toBeCloseTo(1);
    expect(down[down.length - 1]).toBeCloseTo(0);
    for (let i = 0; i < up.length; i++) expect(up[i] ** 2 + down[i] ** 2).toBeCloseTo(1, 5);
    // Half way, each is at 0.707 and not at a half: no dip in the middle.
    expect(up[(up.length - 1) / 2]).toBeCloseTo(Math.SQRT1_2, 5);
    for (let i = 1; i < up.length; i++) {
      expect(up[i]).toBeGreaterThan(up[i - 1]);
      expect(down[i]).toBeLessThan(down[i - 1]);
    }
  });

  it('fades a deck out from wherever its fade in had reached', () => {
    expect(fadeReached(0)).toBeCloseTo(0);
    expect(fadeReached(CROSSFADE / 2)).toBeCloseTo(Math.SQRT1_2, 5);
    expect(fadeReached(CROSSFADE)).toBeCloseTo(1);
    expect(fadeReached(CROSSFADE * 9)).toBe(1);
    expect(fadeReached(-1)).toBe(0);
    const part = fadeCurve('out', fadeReached(CROSSFADE / 3));
    expect(part[0]).toBeCloseTo(fadeReached(CROSSFADE / 3));
    expect(part[part.length - 1]).toBeCloseTo(0);
    for (const v of part) expect(v).toBeLessThanOrEqual(part[0] + 1e-9);
    // Long enough to be a fade and not a cut.
    expect(CROSSFADE).toBeGreaterThan(1);
  });
});

describe('the contract score', () => {
  it('writes the same bar the same way every time', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const bar of [0, 5, 31, 64, 301]) expect(composeContractBar(variant, bar)).toEqual(composeContractBar(variant, bar));
    }
  });

  it('stays in its key', () => {
    for (const variant of CONTRACT_VARIANTS) {
      for (const events of cycle(variant)) {
        for (const f of pitched(events)) expect(KEY, `${variant} ${f}`).toContain(noteOf(f));
      }
      for (const phrase of contractPhrases(variant)) for (const f of phrase) expect(KEY, `${variant} ${f}`).toContain(noteOf(f));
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
          if (e.kind !== 'drone') {
            expect(e.gain).toBeGreaterThan(0);
            expect(e.gain).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('has a steady pulse for a backbone: the first and third beat of every bar, and never a drum', () => {
    for (const variant of CONTRACT_VARIANTS) {
      cycle(variant).forEach((events, bar) => {
        const backbone = of(events, 'tick').filter((e) => e.tier === 0);
        // The piece opens on a bar of drone and chord alone.
        if (bar === 0) return expect(of(events, 'tick')).toEqual([]);
        const steps = backbone.map(step);
        expect(steps, `${variant} bar ${bar}`).toContain(0);
        expect(steps, `${variant} bar ${bar}`).toContain(8);
        // The strike on the bar line is the firmest of them.
        const downbeat = backbone.find((e) => step(e) === 0)!;
        for (const e of of(events, 'tick')) expect(e.gain).toBeLessThanOrEqual(downbeat.gain);
        // A drone and a chord under it in every bar or the one before.
        expect(of(events, 'drone')).toHaveLength(1);
      });
    }
  });

  it('writes the pulse in tiers, each one dividing the last: beats, then eighths, then sixteenths', () => {
    const ticks = (variant: ContractVariant, tier: number) => of(composeContractBar(variant, 1), 'tick').filter((e) => e.tier === tier);
    // Act 1: two beats, the other two, the four eighths between, the eight sixteenths between those.
    expect(ticks('attack', 0).map(step)).toEqual([0, 8]);
    expect(ticks('attack', 1).map(step)).toEqual([4, 12]);
    expect(ticks('attack', 2).map(step)).toEqual([2, 6, 10, 14]);
    expect(ticks('attack', 3).map(step)).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    for (const variant of CONTRACT_VARIANTS) {
      for (const events of cycle(variant)) {
        const all = of(events, 'tick');
        // What a run adds is softer than the backbone, and what tension adds is softer still.
        const loudest = (tier: number) => Math.max(0, ...all.filter((e) => e.tier === tier).map((e) => e.gain));
        if (!all.length) continue;
        expect(loudest(1), variant).toBeLessThan(loudest(0));
        expect(loudest(2), variant).toBeLessThan(loudest(1));
        if (loudest(3)) expect(loudest(3), variant).toBeLessThan(loudest(2));
        // The beats are on one layer of the mixer and the divisions on another.
        for (const e of all) expect(e.layer, variant).toBe(e.tier < 2 ? 'benchPulse' : 'benchTension');
        // No two strikes land together.
        expect(new Set(all.map(step)).size, variant).toBe(all.length);
      }
    }
  });

  it('is sparse while planning: a run adds beats and a higher note to each chord, and takes nothing away', () => {
    for (const variant of CONTRACT_VARIANTS) {
      cycle(variant).forEach((events, bar) => {
        if (bar === 0) return;
        const light = planned(events);
        expect(of(light, 'tick').length, variant).toBeGreaterThanOrEqual(2);
        expect(of(light, 'tick').length, variant).toBeLessThanOrEqual(3);
        expect(of(light, 'tick').length, variant).toBeLessThan(of(events, 'tick').length / 2);
        expect(of(light, 'note'), variant).toEqual(of(events, 'note'));
        if (bar % 2 === 0) {
          expect(of(light, 'pad').length, variant).toBeGreaterThanOrEqual(3);
          expect(of(events, 'pad').length, variant).toBe(of(light, 'pad').length + 1);
          // The note a run adds is the highest of the chord.
          const added = of(events, 'pad').find((e) => e.run)!;
          for (const e of of(light, 'pad')) expect(added.freq).toBeGreaterThan(e.freq);
        }
      });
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
      // And a good many leave the melody out, so it breathes.
      expect(first.filter((s) => s === '').length, variant).toBeGreaterThan(16);
      // The chords move as well.
      expect(new Set(Array.from({ length }, (_, bar) => contractChord(variant, bar))).size, variant).toBeGreaterThanOrEqual(4);
    }
  });

  it('gives Act 2 and The Wall variations of their own on the one piece', () => {
    const whole = (variant: ContractVariant) => JSON.stringify(bars(variant, 0, 16));
    expect(whole('defend')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('defend'));
    const chords = (variant: ContractVariant) => Array.from({ length: contractCycleBars(variant) }, (_, bar) => contractChord(variant, bar));

    // Defending is steadier. Every melody note is on a beat, and attacking pushes between them.
    const melody = (variant: ContractVariant) => cycle(variant).flatMap((e) => of(e, 'note'));
    expect(melody('defend').filter((e) => !onGrid(e, 4))).toEqual([]);
    expect(melody('attack').filter((e) => !onGrid(e, 4)).length).toBeGreaterThan(30);
    // Its pulse divides once, into eighths, and no further.
    const ticks = cycle('defend').flatMap((e) => of(e, 'tick'));
    expect(ticks.filter((e) => !onGrid(e, 2))).toEqual([]);
    expect(ticks.some((e) => e.tier === 3)).toBe(false);
    expect(cycle('attack').flatMap((e) => of(e, 'tick')).some((e) => e.tier === 3)).toBe(true);
    // And it leans on the major chords of the key, where attacking sits on the minor.
    const major = (names: string[]) => names.filter((n) => /^[A-G]$/.test(n)).length / names.length;
    expect(major(chords('defend'))).toBeGreaterThan(0.5);
    expect(major(chords('attack'))).toBeLessThan(0.5);

    // The Wall has no thirds: bare, cold chords, in what is written as well as in name.
    for (const name of new Set(chords('wall'))) expect(name).toMatch(/5$/);
    for (let bar = 0; bar < contractCycleBars('wall'); bar += 2) {
      const pads = of(composeContractBar('wall', bar), 'pad');
      const low = Math.min(...pads.map((e) => e.freq));
      for (const e of pads) expect([0, 7]).toContain(((Math.round(12 * Math.log2(e.freq / low)) % 12) + 12) % 12);
    }
    // And it is the emptiest of the three.
    const count = (variant: ContractVariant) => cycle(variant).reduce((n, e) => n + of(e, 'note').length + of(e, 'tick').length, 0);
    expect(count('wall')).toBeLessThan(count('attack') * 0.6);
    expect(count('wall')).toBeLessThan(count('defend'));
  });
});

describe('the contract mix', () => {
  it('is sparse while a pattern is planned: the drone, the chords, the melody and the slow pulse', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const mix = contractMix('planning', 0.9, variant);
      expect(mix.layers.benchDrone).toBeGreaterThan(0);
      expect(mix.layers.benchPad).toBeGreaterThan(0);
      expect(mix.layers.benchMelody).toBeGreaterThan(0);
      expect(mix.layers.benchPulse).toBeGreaterThan(0);
      expect(mix.layers.benchTension).toBe(0);
      // None of what a run adds, however far the lock bit is said to have leaked.
      expect([mix.run, mix.tight, mix.edge, mix.bright]).toEqual([0, 0, 0, 0]);
    }
  });

  it('is fuller during a run, and tightens as the lock bit leaks: first eighths, then sixteenths', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const planning = contractMix('planning', 0, variant);
      let last = contractMix('running', 0, variant);
      expect(last.run).toBe(1);
      expect(last.layers.benchTension).toBeGreaterThan(0);
      expect(last.layers.benchPulse).toBeGreaterThanOrEqual(planning.layers.benchPulse);
      expect(last.layers.benchPad).toBeGreaterThanOrEqual(planning.layers.benchPad);
      expect(last.cutoff).toBeGreaterThan(planning.cutoff);
      // With the lock bit full it is the four beats and nothing more.
      expect([last.tight, last.edge, last.bright]).toEqual([0, 0, 0]);
      for (const x of [0.2, 0.4, 0.6, 0.8, 1]) {
        const mix = contractMix('running', x, variant);
        expect(mix.tight).toBeGreaterThanOrEqual(last.tight);
        expect(mix.edge).toBeGreaterThanOrEqual(last.edge);
        expect(mix.bright).toBeGreaterThan(last.bright);
        expect(mix.cutoff).toBeGreaterThan(last.cutoff);
        last = mix;
      }
      // The eighths come first and are all there by the time the sixteenths begin.
      expect(contractMix('running', 0.3, variant).tight).toBeGreaterThan(0);
      expect(contractMix('running', 0.5, variant).edge).toBe(0);
      expect(contractMix('running', 0.55, variant).tight).toBeCloseTo(contractMix('running', 1, variant).tight);
      expect(contractMix('running', 1, variant).edge).toBeGreaterThan(0.5);
    }
  });

  it('builds tension without volume: the level never rises as the lock bit leaks', () => {
    for (const variant of CONTRACT_VARIANTS) {
      let last = contractMix('running', 0, variant);
      for (const x of [0.2, 0.4, 0.6, 0.8, 1]) {
        const mix = contractMix('running', x, variant);
        expect(mix.level).toBeLessThanOrEqual(last.level);
        // No layer is turned up either. What changes is how much of the pulse is let through.
        expect(mix.layers).toEqual(last.layers);
        last = mix;
      }
      // And a run is never more than a little above the planning level.
      expect(contractMix('running', 0, variant).level / contractMix('planning', 0, variant).level).toBeLessThan(1.25);
    }
  });

  it('relaxes at once when a refresh fills the lock bit back up', () => {
    const tight = contractMix('running', 0.9, 'attack');
    const relaxed = contractMix('running', 0, 'attack');
    expect(tight.tight).toBeGreaterThan(0.9);
    expect(tight.edge).toBeGreaterThan(0.3);
    expect(relaxed.cutoff).toBeLessThan(tight.cutoff);
    expect([relaxed.tight, relaxed.edge, relaxed.bright]).toEqual([0, 0, 0]);
  });

  it('presses less when defending, and less again on The Wall', () => {
    const at = (variant: ContractVariant) => contractMix('running', 1, variant);
    expect(at('defend').tight).toBeLessThan(at('attack').tight);
    expect(at('wall').tight).toBeLessThan(at('defend').tight);
    expect(at('defend').edge).toBeLessThan(at('attack').edge);
    expect(at('wall').edge).toBeLessThan(at('defend').edge);
  });

  it('thins to a quiet, muffled version while paused', () => {
    const planning = contractMix('planning', 0, 'attack');
    const paused = contractMix('paused', 0.8, 'attack');
    expect(paused.level).toBeLessThan(planning.level * 0.6);
    expect(paused.cutoff).toBeLessThan(planning.cutoff / 3);
    expect(paused.layers.benchTension).toBe(0);
    expect([paused.run, paused.tight, paused.edge, paused.bright]).toEqual([0, 0, 0, 0]);
    expect(paused.layers.benchMelody).toBeLessThan(planning.layers.benchMelody);
    expect(paused.layers.benchPulse).toBeLessThan(planning.layers.benchPulse);
    expect(paused.layers.benchPad).toBeLessThan(planning.layers.benchPad);
    // It is thin, not gone.
    expect(paused.layers.benchDrone).toBeGreaterThan(0);
    expect(paused.layers.benchPulse).toBeGreaterThan(0);
  });

  it('stops the pulse on a win and on a fail, and leaves the ending to be heard', () => {
    for (const phase of ['won', 'failed'] as const) {
      const mix = contractMix(phase, 1, 'attack');
      expect(mix.layers.benchPad + mix.layers.benchMelody + mix.layers.benchPulse + mix.layers.benchTension).toBe(0);
      expect(mix.layers.benchResolve).toBe(1);
      expect([mix.run, mix.tight, mix.edge, mix.bright]).toEqual([0, 0, 0, 0]);
      // A few seconds for the stings before the planning version comes back.
      expect(RESULT_HOLD[phase]).toBeGreaterThan(2);
    }
    // A win resolves over the drone. A fail drops everything.
    expect(contractMix('won', 1, 'attack').layers.benchDrone).toBeGreaterThan(0);
    expect(contractMix('failed', 1, 'attack').layers.benchDrone).toBe(0);
  });

  it('copes with a nonsense intensity', () => {
    expect(contractMix('running', Number.NaN, 'attack')).toEqual(contractMix('running', 0, 'attack'));
    expect(contractMix('running', 7, 'attack')).toEqual(contractMix('running', 1, 'attack'));
    expect(contractMix('running', -2, 'attack')).toEqual(contractMix('running', 0, 'attack'));
  });
});
