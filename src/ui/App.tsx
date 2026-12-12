import { useCallback, useEffect, useMemo, useState } from 'react';
import { learnedByWinning } from '../game/mechanics';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { AttackBench } from './bench/AttackBench';
import { DefendBench } from './bench/DefendBench';
import { FieldManual } from './bench/FieldManual';
import { MapScreen } from './bench/MapScreen';
import { PaperPage } from './bench/PaperPage';
import { SandboxBench } from './bench/SandboxBench';
import { GameContext, type Game } from './game';
import { HowReal } from './HowReal';
import { loadProgress, recordResult, saveProgress, type LevelProgress, type Progress } from './progress';
import { loadSettings, saveSettings, tutorialPending, type Settings } from './settings';
import { playBlip, setMuted, unlockAudio } from './sound';
import { TitleScreen } from './TitleScreen';

type Route =
  | { kind: 'title' }
  | { kind: 'bench' }
  | { kind: 'attack'; index: number }
  | { kind: 'defend'; index: number }
  | { kind: 'sandbox' }
  | { kind: 'manual' }
  | { kind: 'how-real' };

function parseHash(hash: string): Route {
  const [, section, id] = hash.replace(/^#/, '').split('/');
  if (section === 'attack') {
    const index = ATTACK_LEVELS.findIndex((l) => l.id === id);
    if (index >= 0) return { kind: 'attack', index };
  }
  if (section === 'defend') {
    const index = DEFEND_LEVELS.findIndex((l) => l.id === id);
    if (index >= 0) return { kind: 'defend', index };
  }
  if (section === 'bench') return { kind: 'bench' };
  if (section === 'sandbox') return { kind: 'sandbox' };
  if (section === 'manual') return { kind: 'manual' };
  if (section === 'how-real') return { kind: 'how-real' };
  return { kind: 'title' };
}

function sameRoute(a: Route, b: Route): boolean {
  return a.kind === b.kind && ('index' in a ? a.index : -1) === ('index' in b ? b.index : -1);
}

function currentHash(): string {
  try {
    return window.location.hash;
  } catch {
    return '';
  }
}

const FIRST = ATTACK_LEVELS[0].id;

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(currentHash()));
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  useEffect(() => {
    const onHash = () => {
      const next = parseHash(currentHash());
      // Keep the same object when nothing changed, so focus is not pulled back to the top of the page.
      setRoute((prev) => (sameRoute(prev, next) ? prev : next));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const titles: Record<Route['kind'], string> = {
      title: 'Hammer Time',
      bench: 'The bench | Hammer Time',
      attack: route.kind === 'attack' ? `${ATTACK_LEVELS[route.index].title} | Hammer Time` : '',
      defend: route.kind === 'defend' ? `${DEFEND_LEVELS[route.index].title} | Hammer Time` : '',
      sandbox: 'Sandbox | Hammer Time',
      manual: 'Field Manual | Hammer Time',
      'how-real': 'How real is this? | Hammer Time',
    };
    document.title = titles[route.kind];
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [route]);

  // Browsers only allow sound after a gesture, so audio starts on the first one.
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => setMuted(settings.muted), [settings.muted]);

  const change = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const learn = useCallback((ids: readonly string[]) => {
    setSettings((prev) => {
      const fresh = ids.filter((id) => !prev.seen.includes(id));
      if (fresh.length === 0) return prev;
      const next = { ...prev, seen: [...prev.seen, ...fresh] };
      saveSettings(next);
      return next;
    });
  }, []);

  const record = useCallback(
    (id: string, u: LevelProgress) => {
      setProgress((prev) => {
        const next = recordResult(prev, id, u);
        saveProgress(next);
        return next;
      });
      if (u.completed) learn(learnedByWinning(id));
    },
    [learn],
  );

  const failed = useCallback((id: string) => {
    setProgress((prev) => {
      const failedRuns = (prev[id]?.failedRuns ?? 0) + 1;
      const next = recordResult(prev, id, { completed: false, failedRuns });
      saveProgress(next);
      return next;
    });
  }, []);

  const go = useCallback((hash: string) => {
    window.location.hash = hash;
  }, []);

  const toggleSound = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      saveSettings(next);
      setMuted(next.muted);
      if (!next.muted) {
        unlockAudio();
        playBlip(880);
      }
      return next;
    });
  }, []);

  const hasCleared = Object.values(progress).some((p) => p.completed);
  const tutorialOnOffer = tutorialPending(settings, hasCleared);
  const game = useMemo<Game>(
    () => ({ progress, settings, tutorialOnOffer, change, toggleSound, go, record, failed, learn }),
    [progress, settings, tutorialOnOffer, change, toggleSound, go, record, failed, learn],
  );

  let screen;
  switch (route.kind) {
    case 'title':
      screen = (
        <TitleScreen
          progress={progress}
          muted={settings.muted}
          tutorialPending={tutorialOnOffer}
          onToggleSound={toggleSound}
          onOpen={go}
          onReplayTutorial={() => {
            change({ tutorialDone: false });
            go(`#/attack/${FIRST}`);
          }}
        />
      );
      break;
    case 'bench':
      screen = <MapScreen />;
      break;
    case 'attack': {
      const level = ATTACK_LEVELS[route.index];
      const last = route.index + 1 >= ATTACK_LEVELS.length;
      screen = (
        <AttackBench
          key={level.id}
          level={level}
          number={route.index + 1}
          hasNext={!last || DEFEND_LEVELS.length > 0}
          tutorial={level.id === FIRST && tutorialOnOffer}
          onNext={() => go(last ? `#/defend/${DEFEND_LEVELS[0].id}` : `#/attack/${ATTACK_LEVELS[route.index + 1].id}`)}
        />
      );
      break;
    }
    case 'defend': {
      const level = DEFEND_LEVELS[route.index];
      const last = route.index + 1 >= DEFEND_LEVELS.length;
      screen = (
        <DefendBench
          key={level.id}
          level={level}
          number={route.index + 1}
          hasNext={!last}
          onNext={() => go(`#/defend/${DEFEND_LEVELS[route.index + 1].id}`)}
        />
      );
      break;
    }
    case 'sandbox':
      screen = <SandboxBench />;
      break;
    case 'manual':
      screen = (
        <PaperPage>
          <h1 className="visually-hidden">Field Manual</h1>
          <FieldManual />
        </PaperPage>
      );
      break;
    case 'how-real':
      screen = (
        <PaperPage>
          <HowReal />
        </PaperPage>
      );
      break;
  }

  return <GameContext.Provider value={game}>{screen}</GameContext.Provider>;
}
