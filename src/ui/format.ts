import type { DefenseSpec } from '../sim';

export function pct(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

export const DEFENSE_NAMES: Record<DefenseSpec['id'], string> = {
  none: 'No defense',
  refreshRate: 'Faster refresh',
  para: 'PARA',
  trr: 'TRR',
  graphene: 'Graphene',
};

export function describeDefense(spec: DefenseSpec): string {
  switch (spec.id) {
    case 'none':
      return 'No defense';
    case 'refreshRate':
      return `Refresh ${spec.multiplier}x as often`;
    case 'para':
      return `PARA, p = ${spec.p}`;
    case 'trr':
      return `TRR, ${spec.tableSize} entries, threshold ${spec.threshold}`;
    case 'graphene':
      return `Graphene, ${spec.counters} counters, threshold ${spec.threshold}, radius ${spec.radius}`;
  }
}
