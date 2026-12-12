import { useCallback, useEffect, useState } from 'react';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { AttackScreen } from './AttackScreen';
import { BenchScreen } from './bench/BenchScreen';
import { DefendScreen } from './DefendScreen';
import { HowReal } from './HowReal';
import { LevelSelect } from './LevelSelect';
import { loadProgress, recordResult, saveProgress, type LevelProgress, type Progress } from './progress';
import { SandboxScreen } from './SandboxScreen';
import { loadSettings, saveSettings, tutorialPending, type Settings } from './settings';
import { playBlip, setMuted, unlockAudio } from './sound';
import { TitleScreen } from './TitleScreen';

type Route =
  | { kind: 'title' }
  | { kind: 'bench' }
  | { kind: 'attack'; index: number }
  | { kind: 'defend'; index: number }
  | { kind: 'sandbox' }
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
  const [bannerDismissed, setBannerDismissed] = useState(false);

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

  const changeSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const toggleSound = () => {
    const muted = !settings.muted;
    setMuted(muted);
    changeSettings({ muted });
    if (!muted) {
      unlockAudio();
      playBlip(880);
    }
  };

  const update = useCallback((id: string, u: LevelProgress) => {
    setProgress((prev) => {
      const next = recordResult(prev, id, u);
      saveProgress(next);
      return next;
    });
  }, []);

  const go = (hash: string) => {
    window.location.hash = hash;
  };

  const attackId = route.kind === 'attack' ? ATTACK_LEVELS[route.index].id : '';
  const onAttackComplete = useCallback((u: LevelProgress) => update(attackId, u), [attackId, update]);
  const onFailedRun = useCallback(() => {
    setProgress((prev) => {
      const failedRuns = (prev[attackId]?.failedRuns ?? 0) + 1;
      const next = recordResult(prev, attackId, { completed: false, failedRuns });
      saveProgress(next);
      return next;
    });
  }, [attackId]);
  const defendId = route.kind === 'defend' ? DEFEND_LEVELS[route.index].id : '';
  const onDefendResult = useCallback((u: LevelProgress) => update(defendId, u), [defendId, update]);
  const onTutorialDone = useCallback(() => changeSettings({ tutorialDone: true }), [changeSettings]);

  const hasCleared = Object.values(progress).some((p) => p.completed);
  const tutorialOnOffer = tutorialPending(settings, hasCleared);

  if (route.kind === 'title') {
    return (
      <TitleScreen
        progress={progress}
        muted={settings.muted}
        tutorialPending={tutorialOnOffer}
        onToggleSound={toggleSound}
        onOpen={go}
        onReplayTutorial={() => {
          changeSettings({ tutorialDone: false });
          go(`#/attack/${FIRST}`);
        }}
      />
    );
  }

  // The first contract is played on the bench, which is a full screen of its own.
  if (route.kind === 'attack' && attackId === FIRST) {
    return (
      <BenchScreen
        key={attackId}
        level={ATTACK_LEVELS[route.index]}
        number={route.index + 1}
        progress={progress[attackId]}
        hasNext={route.index + 1 < ATTACK_LEVELS.length}
        tutorial={tutorialOnOffer}
        muted={settings.muted}
        onToggleSound={toggleSound}
        onTutorialDone={onTutorialDone}
        onComplete={onAttackComplete}
        onFailedRun={onFailedRun}
        onNext={() => go(`#/attack/${ATTACK_LEVELS[route.index + 1].id}`)}
      />
    );
  }

  // Someone who arrives by link at a later screen, with nothing saved, gets a pointer to the tutorial.
  const onLevelScreen = route.kind === 'attack' || route.kind === 'defend' || route.kind === 'sandbox';
  const showNewHere = onLevelScreen && attackId !== FIRST && tutorialOnOffer && !hasCleared && !bannerDismissed;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <nav className="topbar" aria-label="Main">
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true" />
          HAMMER<span>TIME</span>
        </a>
        <div className="topbar-right">
          <div className="nav-links">
            <a href="#/bench" aria-current={route.kind === 'bench' ? 'page' : undefined}>
              Bench
            </a>
            <a href="#/sandbox" aria-current={route.kind === 'sandbox' ? 'page' : undefined}>
              Sandbox
            </a>
            <a href="#/how-real" aria-current={route.kind === 'how-real' ? 'page' : undefined}>
              How real is this?
            </a>
          </div>
          <button
            type="button"
            className="sound-toggle"
            role="switch"
            aria-checked={!settings.muted}
            onClick={toggleSound}
          >
            Sound <span className="state">{settings.muted ? 'off' : 'on'}</span>
          </button>
        </div>
      </nav>
      <main id="main" tabIndex={-1}>
        {showNewHere && (
          <p className="new-here">
            <span>
              New here? <a href={`#/attack/${FIRST}`}>Play the tutorial</a>. It takes under a minute.
            </span>
            <button type="button" aria-label="Dismiss" onClick={() => setBannerDismissed(true)}>
              {'✕'}
            </button>
          </p>
        )}
        {route.kind === 'bench' && <LevelSelect progress={progress} />}
        {route.kind === 'attack' && (
          <AttackScreen
            key={attackId}
            level={ATTACK_LEVELS[route.index]}
            number={route.index + 1}
            total={ATTACK_LEVELS.length}
            progress={progress[attackId]}
            hasNext={route.index + 1 < ATTACK_LEVELS.length || DEFEND_LEVELS.length > 0}
            onComplete={onAttackComplete}
            onFailedRun={onFailedRun}
            onNext={() =>
              go(
                route.index + 1 < ATTACK_LEVELS.length
                  ? `#/attack/${ATTACK_LEVELS[route.index + 1].id}`
                  : `#/defend/${DEFEND_LEVELS[0].id}`,
              )
            }
          />
        )}
        {route.kind === 'defend' && (
          <DefendScreen
            key={defendId}
            level={DEFEND_LEVELS[route.index]}
            number={route.index + 1}
            progress={progress[defendId]}
            hasNext={route.index + 1 < DEFEND_LEVELS.length}
            onResult={onDefendResult}
            onNext={() => go(`#/defend/${DEFEND_LEVELS[route.index + 1].id}`)}
          />
        )}
        {route.kind === 'sandbox' && <SandboxScreen />}
        {route.kind === 'how-real' && <HowReal />}
      </main>
      <footer className="footer">
        <span>A teaching simulation. Numbers are scaled down.</span>
        <a href="#/how-real">How real is this?</a>
        <a href="https://github.com/rarya02/hammer-time">Source</a>
      </footer>
    </>
  );
}
