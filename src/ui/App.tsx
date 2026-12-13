import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canonicalPattern, earnedFromState } from '../game/achievements';
import { learnedByWinning } from '../game/mechanics';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { ActEnd } from './bench/ActEnd';
import { AttackBench } from './bench/AttackBench';
import { CommendationToast } from './bench/Commendations';
import { DefendBench } from './bench/DefendBench';
import { FieldManual } from './bench/FieldManual';
import { MapScreen } from './bench/MapScreen';
import { Mixer } from './bench/Mixer';
import { PaperPage } from './bench/PaperPage';
import { SandboxBench } from './bench/SandboxBench';
import { GameContext, type Game } from './game';
import { HowReal } from './HowReal';
import type { IntroPart } from '../game/intro';
import { Intro } from './intro/Intro';
import { loadProgress, recordResult, saveProgress, type LevelProgress, type Progress } from './progress';
import { introPending, loadSettings, saveSettings, tutorialPending, type Settings } from './settings';
import { playBlip, setHum, setMix, setMusic, setMusicVolume, setMuted, setVolume, unlockAudio, type MusicState, type SoundName } from './sound';
import { TitleScreen } from './TitleScreen';

type Route =
  | { kind: 'title' }
  | { kind: 'bench' }
  | { kind: 'attack'; index: number }
  | { kind: 'defend'; index: number }
  | { kind: 'sandbox' }
  | { kind: 'manual' }
  | { kind: 'act'; act: 1 | 2 }
  | { kind: 'mixer' }
  | { kind: 'intro'; part: IntroPart }
  | { kind: 'how-real' };

/**
 * What the music does on each screen: the whole theme where the player is
 * choosing or reading a result, a quiet bed while a chip is on the bench or
 * a page is being read, and nothing on the mixer, which plays it on request.
 */
const MUSIC: Record<Route['kind'], MusicState> = {
  title: 'full',
  intro: 'full',
  bench: 'full',
  act: 'full',
  attack: 'bed',
  defend: 'bed',
  sandbox: 'bed',
  manual: 'bed',
  'how-real': 'bed',
  mixer: 'off',
};

/** Keys that are held with other keys and should not count as "any key". */
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'OS']);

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
  if (section === 'act' && (id === '1' || id === '2')) return { kind: 'act', act: id === '1' ? 1 : 2 };
  if (section === 'mixer') return { kind: 'mixer' };
  if (section === 'intro') return { kind: 'intro', part: id === 'bug' || id === 'job' ? id : 'all' };
  if (section === 'how-real') return { kind: 'how-real' };
  return { kind: 'title' };
}

function sameRoute(a: Route, b: Route): boolean {
  const key = (r: Route) => ('index' in r ? r.index : 'act' in r ? r.act : 'part' in r ? r.part : -1);
  return a.kind === b.kind && key(a) === key(b);
}

function currentHash(): string {
  try {
    return window.location.hash;
  } catch {
    return '';
  }
}

/** Go to another screen without leaving the current one in the browser's history. */
function replaceHash(hash: string): void {
  try {
    window.location.replace(hash);
  } catch {
    window.location.hash = hash;
  }
}

const FIRST = ATTACK_LEVELS[0].id;

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(currentHash()));
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  // Power: false until the first key, tap or click of this visit. Browsers allow no sound before it.
  const [powered, setPowered] = useState(false);
  const lastHash = useRef(currentHash());
  // Where the intro was opened from, so a replay ends where it began.
  const introFrom = useRef('#/');

  useEffect(() => {
    const onHash = () => {
      const hash = currentHash();
      const next = parseHash(hash);
      if (next.kind === 'intro' && parseHash(lastHash.current).kind !== 'intro') introFrom.current = lastHash.current || '#/';
      lastHash.current = hash;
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
      act: route.kind === 'act' ? `Act ${route.act} report | Hammer Time` : '',
      mixer: 'Mixer | Hammer Time',
      intro: route.kind === 'intro' && route.part === 'job' ? 'The story so far | Hammer Time' : 'What is Rowhammer? | Hammer Time',
      'how-real': 'How real is this? | Hammer Time',
    };
    document.title = titles[route.kind];
    (document.querySelector<HTMLElement>('[data-autofocus]') ?? document.getElementById('main'))?.focus({ preventScroll: true });
  }, [route]);

  // Browsers only allow sound after a gesture, so audio starts on the first one, and that
  // first one is also what switches the bench on. Later gestures wake the audio again if
  // the browser put it to sleep. A click is listened for as well as a press, because
  // assistive technology can activate a control without a pointer or a key.
  const power = useCallback(() => {
    unlockAudio();
    setPowered(true);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || MODIFIERS.has(e.key)) return;
      power();
    };
    window.addEventListener('pointerdown', power);
    window.addEventListener('click', power);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', power);
      window.removeEventListener('click', power);
      window.removeEventListener('keydown', onKey);
    };
  }, [power]);

  useEffect(() => setMuted(settings.muted), [settings.muted]);
  useEffect(() => setVolume(settings.volume), [settings.volume]);
  useEffect(() => setHum(settings.hum), [settings.hum]);
  useEffect(() => setMusicVolume(settings.music), [settings.music]);
  useEffect(() => setMusic(MUSIC[route.kind]), [route.kind]);
  useEffect(() => {
    for (const [name, value] of Object.entries(settings.mix)) setMix(name as SoundName, value);
  }, [settings.mix]);

  // Commendations: new ones are saved and queued for the toast.
  const [toasts, setToasts] = useState<string[]>([]);
  const award = useCallback((ids: readonly string[]) => {
    setSettings((prev) => {
      const fresh = ids.filter((id) => !prev.achievements.includes(id));
      if (fresh.length === 0) return prev;
      const next = { ...prev, achievements: [...prev.achievements, ...fresh] };
      saveSettings(next);
      setToasts((q) => [...q, ...fresh]);
      return next;
    });
  }, []);
  const nextToast = useCallback(() => setToasts((q) => q.slice(1)), []);
  // Some are earned by the state of the save: stars everywhere, a full manual.
  useEffect(() => award(earnedFromState(progress, settings.seen)), [progress, settings.seen, award]);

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

  const failed = useCallback((id: string, pattern?: readonly number[]) => {
    setProgress((prev) => {
      const failedRuns = (prev[id]?.failedRuns ?? 0) + 1;
      const tried = pattern && pattern.length > 0 ? [canonicalPattern(pattern)] : undefined;
      const next = recordResult(prev, id, { completed: false, failedRuns, ...(tried ? { tried } : {}) });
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
  // A new player's first viewing ends in the first contract. Any later one is a replay and ends
  // where it began. Decided when the intro opens, so that marking it seen cannot change its ending.
  const handsOver = useRef<boolean | null>(null);
  if (route.kind !== 'intro' || handsOver.current === null) handsOver.current = introPending(settings, hasCleared);
  // Only the whole intro counts as seen, and only the whole intro leads into the first contract.
  const introPart: IntroPart = route.kind === 'intro' ? route.part : 'all';
  const introHandsOver = handsOver.current && introPart === 'all';
  const leaveIntro = useCallback(() => {
    if (introPart === 'all') change({ introSeen: true });
    replaceHash(introHandsOver ? `#/attack/${FIRST}` : introFrom.current);
  }, [change, introHandsOver, introPart]);
  const game = useMemo<Game>(
    () => ({ progress, settings, tutorialOnOffer, change, toggleSound, go, record, failed, learn, award }),
    [progress, settings, tutorialOnOffer, change, toggleSound, go, record, failed, learn, award],
  );

  let screen;
  switch (route.kind) {
    case 'title':
      screen = (
        <TitleScreen
          progress={progress}
          // With sound switched off there is nothing to wait for, so the title is simply on.
          off={!powered && !settings.muted}
          introFirst={introPending(settings, hasCleared)}
          onPower={power}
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
          hasNext
          tutorial={level.id === FIRST && tutorialOnOffer}
          onNext={() => go(last ? '#/act/1' : `#/attack/${ATTACK_LEVELS[route.index + 1].id}`)}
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
          number={ATTACK_LEVELS.length + route.index + 1}
          hasNext
          last={last}
          onNext={() => go(last ? '#/act/2' : `#/defend/${DEFEND_LEVELS[route.index + 1].id}`)}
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
    case 'act':
      screen = <ActEnd key={route.act} act={route.act} />;
      break;
    case 'mixer':
      screen = (
        <PaperPage>
          <Mixer />
        </PaperPage>
      );
      break;
    case 'intro':
      screen = (
        <Intro
          key={route.part}
          part={route.part}
          handsOver={introHandsOver}
          actOneClosed={!!progress[ATTACK_LEVELS[ATTACK_LEVELS.length - 1].id]?.completed}
          onDone={leaveIntro}
        />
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

  return (
    <GameContext.Provider value={game}>
      {screen}
      <CommendationToast queue={toasts} onDone={nextToast} />
    </GameContext.Provider>
  );
}
