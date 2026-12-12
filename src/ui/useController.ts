import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Simulation } from '../sim';
import { GameController, type ControllerOptions } from './controller';

/** Create a controller once per key and re-render on its notifications. */
export function useController(factory: () => Simulation, opts: ControllerOptions, key: string): GameController {
  const [state, setState] = useState(() => ({ key, controller: new GameController(factory, opts) }));
  let controller = state.controller;
  if (state.key !== key) {
    controller = new GameController(factory, opts);
    setState({ key, controller });
  }
  useSyncExternalStore(controller.subscribe, controller.getVersion, controller.getVersion);
  useEffect(() => () => controller.pause(), [controller]);
  return controller;
}
