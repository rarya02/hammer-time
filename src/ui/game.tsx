import { createContext, useContext } from 'react';
import type { LevelProgress, Progress } from './progress';
import type { Settings } from './settings';

/** Everything a screen needs from the app: saved state and the few ways to change it. */
export interface Game {
  progress: Progress;
  settings: Settings;
  /** True while the guided first contract is still on offer. */
  tutorialOnOffer: boolean;
  change: (patch: Partial<Settings>) => void;
  toggleSound: () => void;
  /** Open the settings panel over whatever is on screen. */
  openSettings: () => void;
  /** Open How to play over whatever is on screen. */
  openHowTo: () => void;
  /** Erase every result, commendation and Field Manual entry. Sound and display settings are kept. */
  resetProgress: () => void;
  go: (hash: string) => void;
  /** Merge a result into a level's progress. Closing a level also files what it taught. */
  record: (levelId: string, update: LevelProgress) => void;
  /** Count a failed run, and remember the pattern it used. */
  failed: (levelId: string, pattern?: readonly number[]) => void;
  /** File mechanics in the Field Manual. */
  learn: (ids: readonly string[]) => void;
  /** Hand out commendations. Ones already earned are ignored. */
  award: (ids: readonly string[]) => void;
}

export const GameContext = createContext<Game | null>(null);

export function useGame(): Game {
  const game = useContext(GameContext);
  if (!game) throw new Error('useGame needs a GameContext provider');
  return game;
}
