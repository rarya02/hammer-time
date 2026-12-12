import { useCallback, useEffect, useMemo, useState } from 'react';
import { SANDBOX_CHIP } from '../game/story';
import { SANDBOX_PRESETS, SANDBOX_START, type SandboxPreset } from '../levels';
import { Simulation, type DefenseSpec, type SimConfig } from '../sim';
import { Announcer } from './Announcer';
import { Controls } from './Controls';
import { DefenseControls, Slider } from './DefenseControls';
import { DefenseInternals } from './DefenseInternals';
import { MemoryGrid } from './MemoryGrid';
import { PatternBar } from './PatternBar';
import { ShortcutLegend } from './Shortcuts';
import { StatsPanel } from './StatsPanel';
import { useController } from './useController';
import { useShortcuts } from './useShortcuts';

export function SandboxScreen() {
  const [config, setConfig] = useState<SimConfig>(SANDBOX_START);
  const [spec, setSpec] = useState<DefenseSpec>({ id: 'none' });
  const [preset, setPreset] = useState<SandboxPreset | null>(null);
  const factory = useCallback(() => new Simulation(config, spec), [config, spec]);
  const c = useController(factory, { budget: null, maxPatternLength: 16 }, 'sandbox');
  const allRows = useMemo(() => Array.from({ length: config.rows }, (_, r) => r), [config.rows]);

  useEffect(() => {
    c.rebuild(factory);
    c.setPattern(c.pattern.filter((r) => r < config.rows));
  }, [c, factory, config.rows]);

  const loadPreset = (p: SandboxPreset) => {
    setConfig(p.config);
    setSpec(p.defense);
    setPreset(p);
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

  return (
    <div className="screen play">
      <Announcer controller={c} />
      <header className="level-head">
        <p className="eyebrow">Sandbox</p>
        <h2>Free play</h2>
        <p className="briefing">Every row is yours. Every parameter is exposed. Changing a parameter resets the run.</p>
      </header>

      <div className="play-grid">
        <div className="play-main">
          <MemoryGrid controller={c} chip={SANDBOX_CHIP} attackerRows={allRows} onRowPick={(r) => c.addRow(r)} />
          <PatternBar controller={c} />
          <section className="panel presets-panel" aria-label="Presets">
            <div className="presets" role="group" aria-label="Load a preset">
              <span className="muted small">Presets:</span>
              {SANDBOX_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`btn small ${preset?.id === p.id ? 'selected' : ''}`}
                  aria-pressed={preset?.id === p.id}
                  onClick={() => loadPreset(p)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <p className="small" aria-live="polite">
              {preset
                ? preset.description
                : 'A preset loads a chip, a defense and a pattern that show one effect. Press Run after loading.'}
            </p>
          </section>
          <Controls controller={c} />
          <StatsPanel controller={c} />
        </div>

        <aside className="play-side">
          <section className="panel">
            <DefenseControls
              spec={spec}
              allowed={['none', 'refreshRate', 'para', 'trr', 'graphene']}
              onChange={setSpec}
              idPrefix="sandbox"
              disabled={c.running}
            />
          </section>
          <DefenseInternals controller={c} />
          <section className="panel">
            <fieldset className="params" disabled={c.running}>
              <legend>Memory</legend>
              <Slider id="sb-rows" label="Rows" min={4} max={32} step={1} value={config.rows} onChange={(v) => set('rows', v)} />
              <Slider id="sb-cols" label="Columns" min={8} max={64} step={1} value={config.cols} onChange={(v) => set('cols', v)} />
              <Slider
                id="sb-refresh"
                label="Refresh interval (ticks)"
                min={8}
                max={256}
                step={8}
                value={config.refreshInterval}
                onChange={(v) => set('refreshInterval', v)}
              />
              <div className="slider">
                <label htmlFor="sb-seed">Seed</label>
                <input
                  id="sb-seed"
                  type="number"
                  min={0}
                  value={config.seed}
                  onChange={(e) => set('seed', Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                />
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={config.refreshDisturbs}
                  onChange={(e) => set('refreshDisturbs', e.target.checked)}
                />
                Defensive refreshes disturb neighbors
              </label>
            </fieldset>
            <fieldset className="params" disabled={c.running}>
              <legend>Disturbance</legend>
              <Slider id="sb-d1" label="d1 (adjacent)" min={0.001} max={0.03} step={0.001} value={config.disturbance.d1} format={(v) => v.toFixed(3)} onChange={(v) => setD('d1', v)} />
              <Slider id="sb-d2" label="d2 (two away)" min={0} max={0.01} step={0.0005} value={config.disturbance.d2} format={(v) => v.toFixed(4)} onChange={(v) => setD('d2', v)} />
              <Slider id="sb-boost" label="Double-sided boost" min={1} max={6} step={0.5} value={config.disturbance.doubleSidedBoost} format={(v) => `${v}x`} onChange={(v) => setD('doubleSidedBoost', v)} />
              <Slider id="sb-pw" label="Pair window (ticks)" min={0} max={32} step={1} value={config.disturbance.pairWindow} onChange={(v) => setD('pairWindow', v)} />
            </fieldset>
            <fieldset className="params" disabled={c.running}>
              <legend>Cell thresholds</legend>
              <Slider id="sb-tmin" label="Normal min" min={0.05} max={1} step={0.05} value={config.thresholds.min} format={(v) => v.toFixed(2)} onChange={(v) => setT('min', Math.min(v, config.thresholds.max))} />
              <Slider id="sb-tmax" label="Normal max" min={0.05} max={1} step={0.05} value={config.thresholds.max} format={(v) => v.toFixed(2)} onChange={(v) => setT('max', Math.max(v, config.thresholds.min))} />
              <Slider id="sb-wf" label="Weak cell share" min={0} max={0.2} step={0.01} value={config.thresholds.weakFraction} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setT('weakFraction', v)} />
              <Slider id="sb-wmin" label="Weak min" min={0.05} max={1} step={0.05} value={config.thresholds.weakMin} format={(v) => v.toFixed(2)} onChange={(v) => setT('weakMin', Math.min(v, config.thresholds.weakMax))} />
              <Slider id="sb-wmax" label="Weak max" min={0.05} max={1} step={0.05} value={config.thresholds.weakMax} format={(v) => v.toFixed(2)} onChange={(v) => setT('weakMax', Math.max(v, config.thresholds.weakMin))} />
            </fieldset>
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setConfig(SANDBOX_START);
                setSpec({ id: 'none' });
                setPreset(null);
              }}
            >
              Restore defaults
            </button>
          </section>
          <ShortcutLegend hint={false} />
        </aside>
      </div>
    </div>
  );
}
