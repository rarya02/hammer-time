import type { Defense, DefenseSpec } from '../types';
import { GrapheneDefense } from './graphene';
import { NoDefense } from './none';
import { ParaDefense } from './para';
import { RefreshRateDefense } from './refreshRate';
import { TrrDefense } from './trr';

export function createDefense(spec: DefenseSpec): Defense {
  switch (spec.id) {
    case 'none':
      return new NoDefense();
    case 'refreshRate':
      return new RefreshRateDefense(spec.multiplier);
    case 'para':
      return new ParaDefense(spec.p);
    case 'trr':
      return new TrrDefense(spec.tableSize, spec.threshold);
    case 'graphene':
      return new GrapheneDefense(spec.counters, spec.threshold, spec.radius);
  }
}

export { GrapheneDefense, grapheneGuarantee } from './graphene';
export type { GrapheneGuarantee, GrapheneGuaranteeInput } from './graphene';
export { NoDefense } from './none';
export { ParaDefense } from './para';
export { RefreshRateDefense } from './refreshRate';
export { TrrDefense } from './trr';
