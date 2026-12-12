import { describe, expect, it } from 'vitest';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { Simulation, type DefenseSpec } from '../sim';
import { GameController } from '../ui/controller';
import { explainBreach, explainHeld } from './explain';

const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
const attack = (id: string) => ATTACK_LEVELS.find((l) => l.id === id)!;

/** Play a pattern to the end of the budget the way the game does, and explain the result. */
function playAndExplain(id: string, pattern: number[]): { text: string; flipped: boolean; c: GameController } {
  const level = attack(id);
  const c = new GameController(() => new Simulation(level.sim, level.defense), {
    budget: level.tickBudget,
    target: level.target,
    maxPatternLength: level.maxPatternLength,
  });
  c.setPattern(pattern);
  c.skipToEnd();
  return { text: explainHeld(level, c.pattern, c.trace, c.save), flipped: c.outcome === 'breached', c };
}

describe('why the vault held', () => {
  it('says so when no row in the pattern is next to the lock bit', () => {
    const { text, flipped } = playAndExplain('first-hammer', [10]);
    expect(flipped).toBe(false);
    expect(text).toContain('Row 10 is 4 rows away from the lock bit');
    expect(text).toContain('row 06 never lost any charge');
  });

  it('names the low point and the regular refresh that undid it', () => {
    const { text, c } = playAndExplain('sandwich', [5]);
    expect(c.save).toMatchObject({ cause: 'window', tick: 64 });
    expect(text).toMatch(/down to \d+% just before tick 64/);
    expect(text).toContain('the regular refresh filled every cell back up');
  });

  it('blames the extra refresh on a chip that refreshes faster', () => {
    const { text, c } = playAndExplain('faster-refresh', [5]);
    expect(c.save?.cause).toBe('extra');
    expect(text).toContain('an extra refresh filled every cell back up');
    expect(text).toContain('refreshes 2 times in every window');
  });

  it('says which count tipped TRR, using the table as it stood at that moment', () => {
    const { text, c } = playAndExplain('table-flood', [5, 7]);
    expect(c.save?.cause).toBe('defense');
    // The run ends on a refresh, which empties the table. The saved moment still has it.
    expect(c.sim.defense.inspect()).toMatchObject({ id: 'trr', entries: [] });
    expect(c.save!.internals).toMatchObject({ id: 'trr' });
    expect((c.save!.internals as { entries: unknown[] }).entries.length).toBe(2);
    expect(text).toMatch(/TRR counted row 0[57] for the eighth time/);
    expect(text).toContain('row 06 included');
  });

  it('says when the coin caught the attacker under PARA', () => {
    const { text, flipped, c } = playAndExplain('lucky-streak', [5]);
    expect(flipped).toBe(false);
    expect(['defense', 'window']).toContain(c.save!.cause);
    expect(text).toMatch(/PARA's coin came up|regular refresh/);
  });

  it('explains every wrong pattern the levels list, without dashes', () => {
    for (const level of ATTACK_LEVELS) {
      for (const trap of level.traps) {
        const { text, flipped } = playAndExplain(level.id, trap);
        expect(flipped, `${level.id} [${trap}]`).toBe(false);
        expect(text.length, `${level.id} [${trap}]`).toBeGreaterThan(30);
        expect(text, `${level.id} [${trap}]`).not.toMatch(DASHES);
        expect(text, `${level.id} [${trap}]`).not.toContain('undefined');
      }
    }
  });
});

describe('why a defense failed', () => {
  it('explains every defense the defender levels list as failing', () => {
    for (const level of DEFEND_LEVELS) {
      for (const spec of level.failing) {
        const c = new GameController(() => new Simulation(level.sim, spec), {
          budget: level.tickBudget,
          target: level.target,
          lockedPattern: level.attackPattern,
          stopOnAnyFlip: true,
        });
        let flipRow = -1;
        c.onTickEvents((events) => {
          for (const e of events) if (e.type === 'flip' && flipRow < 0) flipRow = e.row;
        });
        c.skipToEnd();
        if (c.outcome !== 'breached') continue; // Fails only on other coin sequences.
        const text = explainBreach(level, spec, flipRow, c.sim.currentTick, c.beforeLastTick);
        expect(text, `${level.id} ${spec.id}`).toContain(`flipped on tick ${c.sim.currentTick}`);
        expect(text, `${level.id} ${spec.id}`).not.toMatch(DASHES);
      }
    }
  });

  it('names the cause for the classic mistakes', () => {
    const flood = DEFEND_LEVELS.find((l) => l.id === 'flood-warning')!;
    const small: DefenseSpec = { id: 'trr', tableSize: 2, threshold: 8 };
    expect(explainBreach(flood, small, 6, 40, null)).toContain('The table holds 2 rows and the attacker cycles through 5');
    const blast = DEFEND_LEVELS.find((l) => l.id === 'blast-radius')!;
    const narrow: DefenseSpec = { id: 'graphene', counters: 4, threshold: 8, radius: 1 };
    expect(explainBreach(blast, narrow, 6, 40, null)).toContain('two rows away');
    expect(explainBreach(blast, { id: 'none' }, 6, 40, null)).toContain('Nothing was watching');
  });
});
