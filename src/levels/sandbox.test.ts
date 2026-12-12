import { describe, expect, it } from 'vitest';
import { Simulation, type DefenseSpec, type SimConfig } from '../sim';
import { SANDBOX_PRESETS, type SandboxPreset } from './index';

const TICKS = 640;

function run(config: SimConfig, defense: DefenseSpec, pattern: number[]) {
  const sim = new Simulation(config, defense);
  const flipRows = new Set<number>();
  for (let i = 0; i < TICKS; i++) {
    for (const e of sim.step(pattern[i % pattern.length])) if (e.type === 'flip') flipRows.add(e.row);
  }
  const info = sim.defense.inspect();
  return {
    flips: sim.stats.flips,
    flipRows: [...flipRows].sort((a, b) => a - b),
    defensiveRefreshes: sim.stats.defensiveRefreshes,
    triggers: 'triggers' in info ? info.triggers : 0,
  };
}

const preset = (id: SandboxPreset['id']) => SANDBOX_PRESETS.find((p) => p.id === id)!;

describe('sandbox presets', () => {
  it('has the four presets, each aimed at row 8 of a 16 row chip', () => {
    expect(SANDBOX_PRESETS.map((p) => p.id)).toEqual(['single', 'double', 'many', 'half-double']);
    for (const p of SANDBOX_PRESETS) {
      expect(p.config.rows).toBe(16);
      expect(p.victimRow).toBe(8);
      for (const r of p.pattern) expect(r).not.toBe(p.victimRow);
    }
  });

  it('Single-sided: flips weak cells beside the hammered row only', () => {
    const p = preset('single');
    const r = run(p.config, p.defense, p.pattern);
    expect(r.flips).toBeGreaterThan(0);
    expect(r.flipRows).toContain(8);
    for (const row of r.flipRows) expect([6, 8]).toContain(row);
  });

  it('Double-sided: flips row 8, where single-sided on the same chip flips nothing', () => {
    const p = preset('double');
    const r = run(p.config, p.defense, p.pattern);
    expect(r.flipRows).toEqual([8]);
    expect(run(p.config, p.defense, [7]).flips).toBe(0);
  });

  it('Many-sided: floods the 4 entry TRR table so it never fires, and bits flip', () => {
    const p = preset('many');
    expect(p.defense).toMatchObject({ id: 'trr', tableSize: 4 });
    expect(new Set(p.pattern).size).toBe(5);
    const r = run(p.config, p.defense, p.pattern);
    expect(r.triggers).toBe(0);
    expect(r.defensiveRefreshes).toBe(0);
    expect(r.flipRows).toContain(8);
  });

  it('Many-sided: a 5 entry table holds the same pattern, and the 4 entry table stops double-sided', () => {
    const p = preset('many');
    const five = run(p.config, { id: 'trr', tableSize: 5, threshold: 8 }, p.pattern);
    expect(five.triggers).toBeGreaterThan(0);
    expect(five.flips).toBe(0);
    const double = run(p.config, p.defense, [7, 9]);
    expect(double.triggers).toBeGreaterThan(0);
    expect(double.flips).toBe(0);
  });

  it('Half-Double: TRR refreshes hammer row 8 into flipping', () => {
    const p = preset('half-double');
    const r = run(p.config, p.defense, p.pattern);
    expect(r.triggers).toBeGreaterThan(0);
    expect(r.flipRows).toEqual([8]);
  });

  it('Half-Double: with no defense the same pattern flips nothing', () => {
    const p = preset('half-double');
    expect(run(p.config, { id: 'none' }, p.pattern).flips).toBe(0);
  });
});
