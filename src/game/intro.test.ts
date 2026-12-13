import { describe, expect, it } from 'vitest';
import { CELLS_IN_8GB, INTRO_BEATS, INTRO_BYTE, INTRO_HANDLER, INTRO_TIMELINE } from './intro';

const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

describe('the intro', () => {
  it('is five beats: four from a narrator, the last from the handler', () => {
    expect(INTRO_BEATS).toHaveLength(5);
    for (const beat of INTRO_BEATS.slice(0, 4)) {
      expect(beat.text.length, beat.id).toBeGreaterThan(40);
      // Short enough to read in a few seconds.
      expect(beat.text.length, beat.id).toBeLessThanOrEqual(180);
      // The narrator is nobody: no first person, and never the handler's name.
      expect(beat.text, beat.id).not.toMatch(/\b(I|PARITY|Corvane)\b/);
    }
    expect(INTRO_BEATS[4].text).toBe('');
    expect(INTRO_HANDLER.join(' ')).toContain('hammering');
    expect(INTRO_HANDLER.join(' ')).toContain('Corvane');
    expect(INTRO_HANDLER.join(' ')).toContain('PARITY');
  });

  it('describes every picture in words', () => {
    for (const beat of INTRO_BEATS) expect(beat.picture.length, beat.id).toBeGreaterThan(30);
  });

  it('keeps the handler free of contractions and everything free of long dashes', () => {
    const contraction = /\b(\w+n't|(I|you|we|they|he|she|it|that|there|what|who|let)'(s|re|ll|ve|d|m))\b/i;
    for (const line of INTRO_HANDLER) expect(line, line).not.toMatch(contraction);
    for (const line of [...INTRO_HANDLER, ...INTRO_BEATS.flatMap((b) => [b.text, b.picture]), ...INTRO_TIMELINE.map((e) => e.label)]) {
      expect(line, line).not.toMatch(DASHES);
    }
  });

  it('says what the sources say: flips shown in 2014, and still being fought', () => {
    const real = INTRO_BEATS[3].text;
    // The flips were measured in 2014. The takeover came a year later, so the sentence must not date the exploit to 2014.
    expect(real).toContain('the flips were shown on ordinary computers in 2014');
    expect(real).toContain('still fighting');
    expect(INTRO_TIMELINE.map((e) => e.year)).toEqual(['2014', '2015', '2020', '2025']);
  });

  it('counts the buckets right', () => {
    // 8 GB is 8 x 2^30 bytes of 8 bits each.
    expect(CELLS_IN_8GB).toBe(8 * 2 ** 30 * 8);
    expect(INTRO_BYTE).toHaveLength(8);
    // The bit that flips in beat four is a 1, so the flip reads "a 1 becomes a 0".
    expect(INTRO_BYTE[2]).toBe(1);
  });
});
