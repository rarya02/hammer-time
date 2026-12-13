import type { DefenseId, DefenseSpec } from '../sim';
import { DEFENSE_NAMES } from './format';

export const DEFAULT_SPECS: Record<DefenseId, DefenseSpec> = {
  none: { id: 'none' },
  refreshRate: { id: 'refreshRate', multiplier: 2 },
  para: { id: 'para', p: 0.1 },
  trr: { id: 'trr', tableSize: 4, threshold: 8 },
  graphene: { id: 'graphene', counters: 8, threshold: 8, radius: 2 },
};

const BLURBS: Record<DefenseId, string> = {
  none: 'Rely on the regular refresh only.',
  refreshRate: 'Refresh every row more often. Simple, costly.',
  para: 'Each time a row is opened, refresh its neighbors with probability p.',
  trr: 'Small table of the busiest rows. Refresh their neighbors at a threshold.',
  graphene: 'Misra-Gries counters with a spillover. Sized right, it cannot be flooded.',
};

interface Props {
  spec: DefenseSpec;
  allowed: readonly DefenseId[];
  onChange: (spec: DefenseSpec) => void;
  disabled?: boolean;
  idPrefix: string;
}

export function DefenseControls({ spec, allowed, onChange, disabled, idPrefix }: Props) {
  return (
    <fieldset className="defense-controls" disabled={disabled}>
      <legend>Defense</legend>
      <div className="radio-grid">
        {allowed.map((id) => (
          <label key={id} className={`radio-card ${spec.id === id ? 'checked' : ''}`}>
            <input
              type="radio"
              name={`${idPrefix}-defense`}
              value={id}
              checked={spec.id === id}
              onChange={() => onChange(DEFAULT_SPECS[id])}
            />
            <span className="radio-title">{DEFENSE_NAMES[id]}</span>
            <span className="radio-blurb">{BLURBS[id]}</span>
          </label>
        ))}
      </div>
      <Params spec={spec} onChange={onChange} idPrefix={idPrefix} />
    </fieldset>
  );
}

function Params({ spec, onChange, idPrefix }: { spec: DefenseSpec; onChange: (s: DefenseSpec) => void; idPrefix: string }) {
  switch (spec.id) {
    case 'none':
      return null;
    case 'refreshRate':
      return (
        <Slider
          id={`${idPrefix}-mult`}
          label="Refresh multiplier"
          min={1}
          max={8}
          step={1}
          value={spec.multiplier}
          format={(v) => `${v}x`}
          onChange={(v) => onChange({ ...spec, multiplier: v })}
        />
      );
    case 'para':
      return (
        <Slider
          id={`${idPrefix}-p`}
          label="Probability p"
          min={0}
          max={0.5}
          step={0.01}
          value={spec.p}
          format={(v) => v.toFixed(2)}
          onChange={(v) => onChange({ ...spec, p: v })}
        />
      );
    case 'trr':
      return (
        <>
          <Slider
            id={`${idPrefix}-size`}
            label="Table entries"
            min={1}
            max={16}
            step={1}
            value={spec.tableSize}
            onChange={(v) => onChange({ ...spec, tableSize: v })}
          />
          <Slider
            id={`${idPrefix}-thr`}
            label="Threshold"
            min={1}
            max={64}
            step={1}
            value={spec.threshold}
            onChange={(v) => onChange({ ...spec, threshold: v })}
          />
        </>
      );
    case 'graphene':
      return (
        <>
          <Slider
            id={`${idPrefix}-k`}
            label="Counters"
            min={1}
            max={32}
            step={1}
            value={spec.counters}
            onChange={(v) => onChange({ ...spec, counters: v })}
          />
          <Slider
            id={`${idPrefix}-gt`}
            label="Threshold T"
            min={1}
            max={64}
            step={1}
            value={spec.threshold}
            onChange={(v) => onChange({ ...spec, threshold: v })}
          />
          <Slider
            id={`${idPrefix}-r`}
            label="Radius"
            min={1}
            max={3}
            step={1}
            value={spec.radius}
            onChange={(v) => onChange({ ...spec, radius: v })}
          />
        </>
      );
  }
}

export function Slider({
  id,
  label,
  min,
  max,
  step,
  value,
  onChange,
  format = (v) => String(v),
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={format(value)}
      />
      <output htmlFor={id}>{format(value)}</output>
    </div>
  );
}
