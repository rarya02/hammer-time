import { useCallback, useEffect, useMemo, useState } from 'react';
import { COLLATERAL_FLIPS } from '../../game/achievements';
import { SANDBOX_BRIEF, SANDBOX_CHIP } from '../../game/story';
import { SANDBOX_PRESETS, SANDBOX_START, type SandboxPreset } from '../../levels';
import { Simulation, type DefenseSpec, type SimConfig } from '../../sim';
import { Announcer } from '../Announcer';
import { useGame } from '../game';
import { DefenseControls, Slider } from '../DefenseControls';
import { sfx } from '../sound';
import { useController } from '../useController';
import { useShortcuts } from '../useShortcuts';
import { BenchFrame } from './BenchFrame';
import { BOOT_DONE, Board, useBoot } from './Board';
import { ContractSlip } from './ContractSheet';
import { Deck } from './Deck';
import { DefenseUnit } from './DefenseUnit';
import { Intercom } from './Intercom';
import { Readout } from './Readout';
import { CountersUnit, ScopeUnit } from './Units';

const START_PROBE = { row: 8, col: 16 };

/** The test socket: every row is yours and every parameter is exposed. Nothing here counts. */
export function SandboxBench() {
  const game = useGame();
  const [config, setConfig] = useState<SimConfig>(SANDBOX_START);
  const [spec, setSpec] = useState<DefenseSpec>({ id: 'none' });
  const [preset, setPreset] = useState<SandboxPreset | null>(null);
  const [probe, setProbe] = useState(START_PROBE);
  const factory = useCallback(() => new Simulation(config, spec), [config, spec]);
  // The probe watches one cell for the oscilloscope. Unlike a lock bit, its flip does not end the run.
  const c = useController(factory, { budget: null, maxPatternLength: 16, target: START_PROBE, stopAtTarget: false }, 'sandbox');

  // Keep the probe on the chip when the chip shrinks, and follow it when it moves.
  const row = Math.min(probe.row, config.rows - 1);
  const col = Math.min(probe.col, config.cols - 1);
  useEffect(() => {
    if (c.target?.row !== row || c.target?.col !== col) c.watch({ row, col });
  }, [c, row, col]);
  const boot = useBoot();
  // A run starts at the speed chosen in settings.
  useEffect(() => c.setSpeed(game.settings.speed), [c, game.settings.speed]);
  const allRows = useMemo(() => Array.from({ length: config.rows }, (_, r) => r), [config.rows]);

  useEffect(() => {
    c.rebuild(factory);
    c.setPattern(c.pattern.filter((r) => r < config.rows));
  }, [c, factory, config.rows]);

  useEffect(
    () =>
      c.onTickEvents((events, quiet) => {
        if (quiet) return;
        if (c.sim.stats.flips >= COLLATERAL_FLIPS) game.award(['collateral']);
        for (const e of events) {
          if (e.type === 'activate' && c.speed < 30) sfx.hit(0.2);
          else if (e.type === 'fullRefresh') sfx.refresh();
          else if (e.type === 'flip') sfx.flip();
        }
      }),
    [c],
  );

  const loadPreset = (p: SandboxPreset) => {
    setConfig(p.config);
    setSpec(p.defense);
    setPreset(p);
    setProbe((prev) => ({ row: p.victimRow, col: prev.col }));
    c.setPattern(p.pattern);
    c.reset();
  };

  useShortcuts({
    ' ': () => c.toggle(),
    s: () => c.stepOnce(),
    r: () => c.reset(),
    f: () => c.skipToEnd(),
    Backspace: () => c.removeLast(),
  });

  const set = <K extends keyof SimConfig>(key: K, value: SimConfig[K]) => setConfig((prev) => ({ ...prev, [key]: value }));
  const setD = (key: keyof SimConfig['disturbance'], value: number) =>
    setConfig((prev) => ({ ...prev, disturbance: { ...prev.disturbance, [key]: value } }));
  const setT = (key: keyof SimConfig['thresholds'], value: number) =>
    setConfig((prev) => ({ ...prev, thresholds: { ...prev.thresholds, [key]: value } }));

  const stats = c.sim.stats;
  const on = (step: number) => boot >= step;
  const live = c.running || c.sim.currentTick > 0;
  const reaction = useMemo(() => (preset ? [preset.description] : []), [preset]);

  return (
    <BenchFrame
      className={`${on(BOOT_DONE) ? 'booted' : 'booting'} ${live ? 'is-live' : ''}`}
      mainClass="with-bay defended"
      controller={c}
      onRestart={() => c.reset()}
      slip={<ContractSlip title="Sandbox: free play" chip={SANDBOX_CHIP} goal="Every row is yours. Changing a parameter resets the run." />}
    >
      <Announcer controller={c} />
      <h1 className="visually-hidden">Sandbox</h1>
      <Readout controller={c} />

      <section className="unit bay" aria-label="Chip and defense settings">
        <span className="screw tl" aria-hidden="true" />
        <span className="screw tr" aria-hidden="true" />
        <DefenseControls spec={spec} allowed={['none', 'refreshRate', 'para', 'trr', 'graphene']} onChange={setSpec} idPrefix="sandbox" disabled={c.running} />
        <fieldset className="params">
          <legend>Probe</legend>
          <p className="bay-note">Click any cell on the die to move the probe there.</p>
          <Slider id="sb-probe-row" label="Probe row" min={0} max={config.rows - 1} step={1} value={row} onChange={(v) => setProbe({ row: v, col })} />
          <Slider id="sb-probe-col" label="Probe column" min={0} max={config.cols - 1} step={1} value={col} onChange={(v) => setProbe({ row, col: v })} />
        </fieldset>
        <fieldset className="params" disabled={c.running}>
          <legend>Memory</legend>
          <Slider id="sb-rows" label="Rows" min={4} max={32} step={1} value={config.rows} onChange={(v) => set('rows', v)} />
          <Slider id="sb-cols" label="Columns" min={8} max={64} step={1} value={config.cols} onChange={(v) => set('cols', v)} />
          <Slider id="sb-refresh" label="Refresh interval (ticks)" min={8} max={256} step={8} value={config.refreshInterval} onChange={(v) => set('refreshInterval', v)} />
          <div className="slider">
            <label htmlFor="sb-seed">Seed</label>
            <input id="sb-seed" type="number" min={0} value={config.seed} onChange={(e) => set('seed', Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
          </div>
          <label className="check">
            <input type="checkbox" checked={config.refreshDisturbs} onChange={(e) => set('refreshDisturbs', e.target.checked)} />
            A defense's refresh makes the neighbors leak
          </label>
        </fieldset>
        <fieldset className="params" disabled={c.running}>
          <legend>Leak per opening</legend>
          <Slider id="sb-d1" label="d1 (adjacent)" min={0.001} max={0.03} step={0.001} value={config.disturbance.d1} format={(v) => v.toFixed(3)} onChange={(v) => setD('d1', v)} />
          <Slider id="sb-d2" label="d2 (two away)" min={0} max={0.01} step={0.0005} value={config.disturbance.d2} format={(v) => v.toFixed(4)} onChange={(v) => setD('d2', v)} />
          <Slider id="sb-boost" label="Double-sided boost" min={1} max={6} step={0.5} value={config.disturbance.doubleSidedBoost} format={(v) => `${v}x`} onChange={(v) => setD('doubleSidedBoost', v)} />
          <Slider id="sb-pw" label="Pair window (ticks)" min={0} max={32} step={1} value={config.disturbance.pairWindow} onChange={(v) => setD('pairWindow', v)} />
        </fieldset>
        <fieldset className="params" disabled={c.running}>
          <legend>Where cells flip</legend>
          <Slider id="sb-tmin" label="Normal min" min={0.05} max={1} step={0.05} value={config.thresholds.min} format={(v) => v.toFixed(2)} onChange={(v) => setT('min', Math.min(v, config.thresholds.max))} />
          <Slider id="sb-tmax" label="Normal max" min={0.05} max={1} step={0.05} value={config.thresholds.max} format={(v) => v.toFixed(2)} onChange={(v) => setT('max', Math.max(v, config.thresholds.min))} />
          <Slider id="sb-wf" label="Weak cell share" min={0} max={0.2} step={0.01} value={config.thresholds.weakFraction} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setT('weakFraction', v)} />
          <Slider id="sb-wmin" label="Weak min" min={0.05} max={1} step={0.05} value={config.thresholds.weakMin} format={(v) => v.toFixed(2)} onChange={(v) => setT('weakMin', Math.min(v, config.thresholds.weakMax))} />
          <Slider id="sb-wmax" label="Weak max" min={0.05} max={1} step={0.05} value={config.thresholds.weakMax} format={(v) => v.toFixed(2)} onChange={(v) => setT('weakMax', Math.max(v, config.thresholds.weakMin))} />
        </fieldset>
        <button
          type="button"
          className="bay-reset"
          onClick={() => {
            setConfig(SANDBOX_START);
            setSpec({ id: 'none' });
            setPreset(null);
          }}
        >
          Restore defaults
        </button>
      </section>

      <div className="bench-col left">
      <Board
        controller={c}
        chip={SANDBOX_CHIP}
        boot={boot}
        rows={allRows}
        onRowPick={(r) => c.addRow(r)}
        onCellPick={(r, cc) => setProbe({ row: r, col: cc })}
        probe
        strip={
          <div className="presets" role="group" aria-label="Load a preset">
            {SANDBOX_PRESETS.map((p) => (
              <button key={p.id} type="button" className={`preset ${preset?.id === p.id ? 'selected' : ''}`} aria-pressed={preset?.id === p.id} onClick={() => loadPreset(p)}>
                {p.name}
              </button>
            ))}
          </div>
        }
      />
      <Deck controller={c} />
      </div>

      <div className="bench-col right">
      <ScopeUnit controller={c} on={on(2)} title={`Probe r${String(row).padStart(2, '0')} c${String(col).padStart(2, '0')}`} />
      <aside className="rack" aria-label="Instruments">
        <CountersUnit
          on={on(3)}
          cells={[
            { label: 'Tick', value: String(stats.ticks % 10000).padStart(4, '0') },
            { label: 'Flips', value: String(Math.min(999, stats.flips)).padStart(3, ' '), color: '#ff3d81' },
            { label: 'Refresh in', value: String(Math.min(999, c.sim.ticksUntilRefresh)).padStart(3, '0'), color: '#ffb547' },
          ]}
        />
        <DefenseUnit info={c.sim.defense.inspect()} on={on(3)} />
        <Intercom lines={SANDBOX_BRIEF} reaction={reaction} mood={stats.flips > 0 ? 'win' : 'idle'} on={on(4)} />
      </aside>
      </div>
    </BenchFrame>
  );
}
