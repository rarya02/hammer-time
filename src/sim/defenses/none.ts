import type { Defense, DefenseInternals, RefreshOrder } from '../types';
import { CountingDefense, NOTHING } from './base';

export class NoDefense extends CountingDefense implements Defense {
  readonly id = 'none' as const;
  onActivate(): RefreshOrder {
    return NOTHING;
  }
  onTick(): RefreshOrder {
    return NOTHING;
  }
  onWindowRefresh(): void {}
  inspect(): DefenseInternals {
    return { id: 'none' };
  }
}
