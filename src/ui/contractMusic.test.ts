import { describe, expect, it } from 'vitest';
import {
  CONTRACT_BAR,
  CONTRACT_DRONE,
  CONTRACT_LAYERS,
  CONTRACT_SECTION_BARS,
  CONTRACT_STEP,
  CONTRACT_THEME,
  CONTRACT_VARIANTS,
  RESULT_HOLD,
  composeContractBar,
  contractCycleBars,
  contractFigures,
  contractMix,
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
const planned = (events: ContractEvent[]) => events.filter((e) => !(e.kind === 'tick' && e.tier > 0) && e.kind !== 'pad');

/** Every pitched note in a stretch of either piece. */
const pitched = (events: (MusicEvent | ContractEvent)[]) => events.flatMap((e) => (e.kind === 'pad' || e.kind === 'note' ? [e.freq] : []));
/** A melody as the steps between its notes, in semitones: the same tune in any key reads the same. */
const contour = (freqs: number[]) => freqs.slice(1).map((f, i) => Math.round(12 * Math.log2(f / freqs[i])));
/** Struck notes per minute over a stretch of bars. */
const perMinute = (stretch: { kind: string }[][], bar: number) => (stretch.flat().filter((e) => e.kind === 'note').length / (stretch.length * bar)) * 60;
/** Three times round a variant's form, since no two are quite alike. */
const long = (variant: ContractVariant) => bars(variant, 0, contractCycleBars(variant) * 3);

describe('the title theme and the contract theme: one soundtrack, a piece and a bed', () => {
  const title = Array.from({ length: CYCLE_BARS }, (_, bar) => composeBar(bar));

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
    expect(KEY.filter((n) => minorKey(TITLE_THEME.tonic).includes(n))).toHaveLength(6);
    // What is declared is what is written. The drone sits on the home note, with its fifth above.
    expect(noteOf(CONTRACT_DRONE.root)).toBe(CONTRACT_THEME.tonic);
    expect(noteOf(CONTRACT_DRONE.sub)).toBe(CONTRACT_THEME.tonic);
    expect(noteOf(CONTRACT_DRONE.fifth)).toBe('E');
    for (const f of title.flatMap(pitched)) expect(minorKey(TITLE_THEME.tonic)).toContain(noteOf(f));
    for (const variant of CONTRACT_VARIANTS) for (const f of long(variant).flatMap(pitched)) expect(KEY, variant).toContain(noteOf(f));
  });

  it('is played on the same instruments, with no drums and no sequenced bass', () => {
    const titleKinds = new Set(title.flat().map((e) => e.kind as string));
    for (const variant of CONTRACT_VARIANTS) {
      const kinds = new Set(long(variant).flat().map((e) => e.kind as string));
      // Nothing the title does not have.
      for (const kind of kinds) expect(titleKinds.has(kind), `${variant} ${kind}`).toBe(true);
      expect([...kinds].sort()).toEqual(['drone', 'note', 'pad', 'tick']);
    }
    // Each has its own layers in the mixer.
    expect(CONTRACT_LAYERS.filter((l) => (MUSIC_LAYERS as readonly string[]).includes(l))).toEqual([]);
  });

  it('is far sparser than the title: under a third of its melody notes a minute', () => {
    const theme = perMinute(title, BAR);
    // The title is not busy either: a note every five seconds or so.
    expect(theme).toBeGreaterThan(10);
    for (const variant of CONTRACT_VARIANTS) {
      for (let cycle = 0; cycle < 3; cycle++) {
        const rate = perMinute(bars(variant, cycle * contractCycleBars(variant), contractCycleBars(variant)), CONTRACT_BAR);
        expect(rate, `${variant} cycle ${cycle}`).toBeGreaterThan(0);
        expect(rate, `${variant} cycle ${cycle}`).toBeLessThan(theme / 3);
        expect(rate, `${variant} cycle ${cycle}`).toBeLessThan(4);
      }
    }
  });

  it('has no melody: one struck note or two, and then a long stretch of drone and pulse alone', () => {
    for (const variant of CONTRACT_VARIANTS) {
      // Every figure in the pool is one note or two.
      for (const figure of contractFigures(variant)) expect([1, 2], variant).toContain(figure.length);
      expect(contractFigures(variant).some((f) => f.length === 1), variant).toBe(true);
      expect(contractFigures(variant).some((f) => f.length === 2), variant).toBe(true);

      const stretch = long(variant);
      const withNotes = stretch.flatMap((events, bar) => (of(events, 'note').length ? [bar] : []));
      // A figure never runs over into the next bar, and is never more than two notes as written.
      for (const bar of withNotes) expect(of(stretch[bar], 'note').length, `${variant} bar ${bar}`).toBeLessThanOrEqual(2);
      // At least a quarter of a minute between one figure and the next, and usually much more.
      const gaps = withNotes.slice(1).map((bar, i) => bar - withNotes[i]);
      expect(Math.min(...gaps) * CONTRACT_BAR, variant).toBeGreaterThan(15);
      expect((gaps.reduce((a, b) => a + b, 0) / gaps.length) * CONTRACT_BAR, variant).toBeGreaterThan(22);
      // Nine bars in ten have no note in them at all.
      expect(withNotes.length / stretch.length, variant).toBeLessThan(0.12);
      // The piece opens on a long stretch of the bed alone.
      expect(withNotes[0], variant).toBeGreaterThanOrEqual(8);
    }
    // The title, for contrast, has a note in most of its bars once it is going.
    expect(title.filter((events) => events.some((e) => e.kind === 'note')).length / title.length).toBeGreaterThan(0.4);
  });

  it('has no chord progression: no chords at all while planning, and one held note in a run', () => {
    // The title moves through several chords, each of three notes or more.
    const chords = title.flatMap((events) => {
      const tones = events.flatMap((e) => (e.kind === 'pad' ? [noteOf(e.freq)] : []));
      return tones.length ? [tones] : [];
    });
    for (const tones of chords) expect(tones.length).toBeGreaterThanOrEqual(3);
    expect(new Set(chords.map((t) => [...t].sort().join(' '))).size).toBeGreaterThanOrEqual(4);

    for (const variant of CONTRACT_VARIANTS) {
      const stretch = long(variant);
      const held = stretch.flatMap((events) => of(events, 'pad'));
      expect(held.length, variant).toBeGreaterThan(0);
      // Never more than one at a time: one a bar at most, on an even bar, lasting two bars.
      stretch.forEach((events, bar) => {
        expect(of(events, 'pad').length, `${variant} bar ${bar}`).toBeLessThanOrEqual(1);
        if (bar % 2 === 1) expect(of(events, 'pad'), `${variant} bar ${bar}`).toEqual([]);
      });
      for (const e of held) expect(e.dur).toBeCloseTo(CONTRACT_BAR * 2);
      // And it is always the same note, so nothing progresses.
      expect(new Set(held.map((e) => Math.round(e.freq))).size, variant).toBe(1);
      // It belongs to the run. While planning, and while paused, that layer is shut.
      expect(contractMix('planning', 0.5, variant).layers.benchPad, variant).toBe(0);
      expect(contractMix('paused', 0.5, variant).layers.benchPad, variant).toBe(0);
      expect(contractMix('planning', 0.5, variant).run, variant).toBe(0);
      expect(contractMix('running', 0, variant).layers.benchPad, variant).toBeGreaterThan(0);
      // What is left while planning is the drone, the pulse and the few struck notes.
      expect(new Set(stretch.flatMap(planned).map((e) => e.kind)), variant).toEqual(new Set(['drone', 'tick', 'note']));
    }
  });

  it('no longer nods to the title: nothing in it is three notes long, and nothing opens as the title does', () => {
    // The title's melody, as it is first heard.
    let opening: number[] = [];
    for (let bar = 0; bar < CYCLE_BARS && !opening.length; bar += 2) opening = [...title[bar], ...title[bar + 1]].flatMap((e) => (e.kind === 'note' ? [e.freq] : []));
    expect(opening.length).toBeGreaterThanOrEqual(3);
    const first = contour(opening)[0];
    for (const variant of CONTRACT_VARIANTS) {
      for (const figure of contractFigures(variant)) {
        expect(figure.length, variant).toBeLessThan(3);
        if (figure.length === 2) expect(contour(figure)[0], variant).not.toBe(first);
      }
    }
    // The title never strikes a note twice running. Here that is one of the few figures there are.
    expect(titlePhrases().filter((phrase) => contour(phrase).includes(0))).toEqual([]);
    for (const variant of CONTRACT_VARIANTS) expect(contractFigures(variant).some((f) => f.length === 2 && contour(f)[0] === 0), variant).toBe(true);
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
      for (const figure of contractFigures(variant)) for (const f of figure) expect(KEY, `${variant} ${f}`).toContain(noteOf(f));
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
        // And the drone under it in every bar.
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

  it('is a bed while planning: the drone and two ticks a bar, and a run adds the other beats and one held note', () => {
    for (const variant of CONTRACT_VARIANTS) {
      cycle(variant).forEach((events, bar) => {
        if (bar === 0) return;
        const light = planned(events);
        // Exactly the two beat pulse: the first beat and the third.
        expect(of(light, 'tick').map(step), `${variant} bar ${bar}`).toEqual([0, 8]);
        expect(of(light, 'tick').length, variant).toBeLessThan(of(events, 'tick').length / 2);
        // A run takes nothing away. The few struck notes are the same either way.
        expect(of(light, 'note'), variant).toEqual(of(events, 'note'));
        expect(of(light, 'pad'), variant).toEqual([]);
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
      // No figure is heard twice running.
      const heard = long(variant).map(shape).filter((s) => s !== '').map((s) => s.replace(/[\d.]+:/g, ''));
      for (let i = 1; i < heard.length; i++) if (i % (heard.length / 3) !== 0) expect(heard[i], `${variant} figure ${i}`).not.toBe(heard[i - 1]);
      // The drone drifts from one stretch to the next, which is most of what changes while planning.
      const drift = new Set(bars(variant, 0, length).map((events) => of(events, 'drone')[0].cutoff));
      expect(drift.size, variant).toBeGreaterThanOrEqual(5);
      // The held note of a run breathes out now and then.
      const holding = bars(variant, 0, length).filter((_, bar) => bar % 2 === 0).map((events) => of(events, 'pad').length);
      expect(holding.filter((n) => n === 0).length, variant).toBeGreaterThanOrEqual(4);
      expect(holding.filter((n) => n === 1).length, variant).toBeGreaterThanOrEqual(holding.length / 2);
    }
  });

  it('gives Act 2 and The Wall light variations of their own on the one bed', () => {
    const whole = (variant: ContractVariant) => JSON.stringify(bars(variant, 0, 16));
    expect(whole('defend')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('attack'));
    expect(whole('wall')).not.toBe(whole('defend'));
    const notes = (variant: ContractVariant) => long(variant).flatMap((e) => of(e, 'note'));
    const heldNote = (variant: ContractVariant) => noteOf(long(variant).flatMap((e) => of(e, 'pad'))[0].freq);

    // Defending is steadier. Every struck note is on a beat, and attacking puts them between.
    expect(notes('defend').filter((e) => !onGrid(e, 4))).toEqual([]);
    expect(notes('attack').filter((e) => onGrid(e, 4)).length).toBeLessThan(notes('attack').length / 3);
    // Its figures come at even distances, where the others drift a bar either way.
    const figureBars = (variant: ContractVariant) => long(variant).flatMap((events, bar) => (of(events, 'note').length ? [bar % CONTRACT_SECTION_BARS] : []));
    expect(new Set(figureBars('defend')).size).toBe(1);
    expect(new Set(figureBars('attack')).size).toBeGreaterThan(2);
    // Its pulse divides once, into eighths, and no further.
    const ticks = cycle('defend').flatMap((e) => of(e, 'tick'));
    expect(ticks.filter((e) => !onGrid(e, 2))).toEqual([]);
    expect(ticks.some((e) => e.tier === 3)).toBe(false);
    expect(cycle('attack').flatMap((e) => of(e, 'tick')).some((e) => e.tier === 3)).toBe(true);
    // The note a run holds is the minor third for the attack, and the plain fifth for the defense.
    expect(heldNote('attack')).toBe('C');
    expect(heldNote('defend')).toBe('E');

    // The Wall has no thirds anywhere: home notes and fifths only, the held note included.
    for (const f of long('wall').flatMap(pitched)) expect(['A', 'E']).toContain(noteOf(f));
    // Its bell is higher and rarer than the others' struck notes.
    const average = (variant: ContractVariant) => notes(variant).reduce((sum, e) => sum + e.freq, 0) / notes(variant).length;
    expect(average('wall')).toBeGreaterThan(average('attack') * 1.3);
    expect(notes('wall').length).toBeLessThan(notes('attack').length * 0.8);
    // And it is the emptiest of the three, in a run as well.
    const count = (variant: ContractVariant) => cycle(variant).reduce((n, e) => n + of(e, 'note').length + of(e, 'tick').length + of(e, 'pad').length, 0);
    expect(count('wall')).toBeLessThan(count('attack') * 0.6);
    expect(count('wall')).toBeLessThan(count('defend'));
  });
});

describe('the contract mix', () => {
  it('is a bed while a pattern is planned: the drone, the slow pulse and the few struck notes', () => {
    for (const variant of CONTRACT_VARIANTS) {
      const mix = contractMix('planning', 0.9, variant);
      expect(mix.layers.benchDrone).toBeGreaterThan(0);
      expect(mix.layers.benchPad).toBe(0);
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
      expect(last.layers.benchPad).toBeGreaterThan(planning.layers.benchPad);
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
    expect(paused.layers.benchPad).toBe(0);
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
