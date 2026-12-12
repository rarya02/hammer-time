import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS } from '../levels';
import { explainHeld } from './explain';

const first = ATTACK_LEVELS[0];
const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

describe('why the vault held', () => {
  it('says so when no row in the pattern is next to the lock bit', () => {
    const text = explainHeld(first, [10], [1, 1, 1], 64);
    expect(text).toContain('Row 10 is 4 rows away from the lock bit');
    expect(text).toContain('row 06 never lost any charge');
  });

  it('names the low point and the refresh that undid it', () => {
    // Drains for 63 ticks, is refilled at tick 64, then drains again.
    const trace = [1];
    for (let t = 1; t <= 128; t++) trace.push(t % 64 === 0 ? 1 : 1 - (t % 64) * 0.01);
    const text = explainHeld(first, [5], trace, 64);
    expect(text).toContain('down to 37% at tick 63');
    expect(text).toContain('refresh at tick 64 filled it back up');
  });

  it('says the budget ran out when no refresh was to blame', () => {
    const trace = [1, 0.9, 0.8, 0.7];
    expect(explainHeld(first, [5], trace, 64)).toContain('down to 70% when the budget ran out at tick 3');
  });

  it('uses no em or en dashes', () => {
    expect(explainHeld(first, [10], [1], 64)).not.toMatch(DASHES);
    expect(explainHeld(first, [5], [1, 0.5], 64)).not.toMatch(DASHES);
  });
});
