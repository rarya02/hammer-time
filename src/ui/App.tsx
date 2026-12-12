import { useCallback, useEffect, useState } from 'react';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { AttackScreen } from './AttackScreen';
import { DefendScreen } from './DefendScreen';
import { HowReal } from './HowReal';
import { LevelSelect } from './LevelSelect';
import { loadProgress, recordResult, saveProgress, type LevelProgress, type Progress } from './progress';
import { SandboxScreen } from './SandboxScreen';

type Route =
  | { kind: 'menu' }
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
  if (section === 'sandbox') return { kind: 'sandbox' };
  if (section === 'how-real') return { kind: 'how-real' };
  return { kind: 'menu' };
}

function currentHash(): string {
  try {
    return window.location.hash;
  } catch {
    return '';
  }
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(currentHash()));
  const [progress, setProgress] = useState<Progress>(() => loadProgress());

  useEffect(() => {
    const onHash = () => {
      setRoute(parseHash(currentHash()));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const titles: Record<Route['kind'], string> = {
      menu: 'Hammer Time',
      attack: route.kind === 'attack' ? `${ATTACK_LEVELS[route.index].title} | Hammer Time` : '',
      defend: route.kind === 'defend' ? `${DEFEND_LEVELS[route.index].title} | Hammer Time` : '',
      sandbox: 'Sandbox | Hammer Time',
      'how-real': 'How real is this? | Hammer Time',
    };
    document.title = titles[route.kind];
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [route]);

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
        <div className="nav-links">
          <a href="#/" aria-current={route.kind === 'menu' ? 'page' : undefined}>
            Levels
          </a>
          <a href="#/sandbox" aria-current={route.kind === 'sandbox' ? 'page' : undefined}>
            Sandbox
          </a>
          <a href="#/how-real" aria-current={route.kind === 'how-real' ? 'page' : undefined}>
            How real is this?
          </a>
        </div>
      </nav>
      <main id="main" tabIndex={-1}>
        {route.kind === 'menu' && <LevelSelect progress={progress} onOpen={go} />}
        {route.kind === 'attack' && (
          <AttackScreen
            key={attackId}
            level={ATTACK_LEVELS[route.index]}
            number={route.index + 1}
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
