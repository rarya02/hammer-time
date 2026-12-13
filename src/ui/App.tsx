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
import { setMotion } from './motion';
import { loadProgress, recordResult, saveProgress, type LevelProgress, type Progress } from './progress';
import { HowToPlay } from './HowToPlay';
import { SettingsDialog } from './SettingsDialog';
import { introPending, loadSettings, saveSettings, tutorialPending, withoutProgress, type Settings } from './settings';
import { playBlip, setEffectsVolume, setHum, setMix, setMusic, setMusicVolume, setMuted, setVolume, unlockAudio, type MusicState, type SoundName } from './sound';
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
 * choosing or reading a result, the contract's own music while a chip is on
 * the bench, a quiet bed of the theme while a page is being read, and
 * nothing on the mixer, which plays it on request.
 */
const MUSIC: Record<Route['kind'], MusicState> = {
  title: 'full',
  intro: 'full',
  bench: 'full',
  act: 'full',
  attack: 'contract',
  defend: 'contract',
  sandbox: 'contract',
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

/** Pages that are opened from somewhere and go back there: the manual, the sources, the mixer. */
type PageKind = 'manual' | 'how-real' | 'mixer';
const isPage = (kind: Route['kind']): kind is PageKind => kind === 'manual' || kind === 'how-real' || kind === 'mixer';

/** What to call the way back to a screen. */
function backTo(hash: string): { href: string; label: string } {
  const labels: Record<Route['kind'], string> = {
    title: 'Title',
    bench: 'Map',
    attack: 'Contract',
    defend: 'Contract',
    sandbox: 'Sandbox',
    manual: 'Manual',
    act: 'Report',
    mixer: 'Mixer',
    intro: 'Map',
    'how-real': 'How real is this?',
  };
  const route = parseHash(hash);
  return route.kind === 'intro' ? { href: '#/bench', label: 'Map' } : { href: hash || '#/', label: labels[route.kind] };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(currentHash()));
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [settings, setSettings] = useState<Settings>(() => {
    const loaded = loadSettings();
    // Before the first screen is drawn, so nothing starts moving that should not.
    setMotion(loaded.motion, loaded.shake);
    return loaded;
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  // Power: false until the first key, tap or click of this visit. Browsers allow no sound before it.
  const [powered, setPowered] = useState(false);
  const lastHash = useRef(currentHash());
  // Where the intro was opened from, so a replay ends where it began.
  const introFrom = useRef('#/');
  // True while the intro on screen is the one a new player's first Play started. That one ends in the first contract.
  const firstPlay = useRef(false);
  // Where each page was opened from, so its way back leads there.
  const pageFrom = useRef<Partial<Record<PageKind, string>>>({});

  useEffect(() => {
    const onHash = () => {
      const hash = currentHash();
      const next = parseHash(hash);
      const prevHash = lastHash.current || '#/';
      const prev = parseHash(prevHash);
      if (next.kind === 'intro' && prev.kind !== 'intro') introFrom.current = prevHash;
      if (next.kind !== 'intro') firstPlay.current = false;
      // Coming back to a page from something it opened (the intro, another page) is not opening it again.
      const returning = (prev.kind === 'intro' && introFrom.current === (hash || '#/')) || (isPage(prev.kind) && pageFrom.current[prev.kind] === (hash || '#/'));
      if (isPage(next.kind) && prev.kind !== next.kind && !returning) pageFrom.current[next.kind] = prevHash;
      lastHash.current = hash;
      // Settings and How to play belong to the screen they were opened on.
      setSettingsOpen(false);
      setHowOpen(false);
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
  useEffect(() => setEffectsVolume(settings.effects), [settings.effects]);
  useEffect(() => setMotion(settings.motion, settings.shake), [settings.motion, settings.shake]);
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

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const openHowTo = useCallback(() => setHowOpen(true), []);
  const resetProgress = useCallback(() => {
    setProgress(() => {
      saveProgress({});
      return {};
    });
    setSettings((prev) => {
      const next = withoutProgress(prev);
      saveSettings(next);
      return next;
    });
    setToasts([]);
  }, []);

  const hasCleared = Object.values(progress).some((p) => p.completed);
  const tutorialOnOffer = tutorialPending(settings, hasCleared);
  // The story plays by itself exactly once: the first time a new player presses Play. It is
  // marked as shown at that press, not at its end, so going back to the title half way through
  // does not earn a second showing. That one showing ends in the first contract. Every other
  // one is a replay, asked for from a menu, and ends where it began.
  const playFirst = useCallback(() => {
    firstPlay.current = true;
    change({ introSeen: true });
    go('#/intro');
  }, [change, go]);
  const introPart: IntroPart = route.kind === 'intro' ? route.part : 'all';
  const introHandsOver = route.kind === 'intro' && firstPlay.current && introPart === 'all';
  const leaveIntro = useCallback(() => {
    // Watching the whole of it from a menu counts as having been shown it, too.
    if (introPart === 'all') change({ introSeen: true });
    replaceHash(introHandsOver ? `#/attack/${FIRST}` : introFrom.current);
  }, [change, introHandsOver, introPart]);
  const game = useMemo<Game>(
    () => ({ progress, settings, tutorialOnOffer, change, toggleSound, openSettings, openHowTo, resetProgress, go, record, failed, learn, award }),
    [progress, settings, tutorialOnOffer, change, toggleSound, openSettings, openHowTo, resetProgress, go, record, failed, learn, award],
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
          onOpen={go}
          onPlayFirst={playFirst}
        />
      );
      break;
    case 'bench':
      screen = <MapScreen />;
      break;
    case 'attack': {
      const level = ATTACK_LEVELS[route.index];
      const last = route.index + 1 >= ATTACK_LEVELS.length;
      const done = !!progress[level.id]?.completed;
      screen = (
        <AttackBench
          key={level.id}
          level={level}
          number={route.index + 1}
          tutorial={level.id === FIRST && tutorialOnOffer}
          next={
            last && done
              ? { label: 'Close Act 1', open: true, go: () => go('#/act/1') }
              : { label: 'Next contract', open: done || settings.unlockAll, go: () => go(last ? `#/defend/${DEFEND_LEVELS[0].id}` : `#/attack/${ATTACK_LEVELS[route.index + 1].id}`) }
          }
        />
      );
      break;
    }
    case 'defend': {
      const level = DEFEND_LEVELS[route.index];
      const last = route.index + 1 >= DEFEND_LEVELS.length;
      const done = !!progress[level.id]?.completed;
      screen = (
        <DefendBench
          key={level.id}
          level={level}
          number={ATTACK_LEVELS.length + route.index + 1}
          next={
            last
              ? { label: done ? 'Close Act 2' : 'Next contract', open: done, go: () => go('#/act/2') }
              : { label: 'Next contract', open: done || settings.unlockAll, go: () => go(`#/defend/${DEFEND_LEVELS[route.index + 1].id}`) }
          }
        />
      );
      break;
    }
    case 'sandbox':
      screen = <SandboxBench />;
      break;
    case 'manual':
      screen = (
        <PaperPage back={backTo(pageFrom.current.manual ?? '#/bench')}>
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
        <PaperPage back={backTo(pageFrom.current.mixer ?? '#/bench')}>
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
        <PaperPage back={backTo(pageFrom.current['how-real'] ?? '#/')}>
          <HowReal />
        </PaperPage>
      );
      break;
  }

  return (
    <GameContext.Provider value={game}>
      {screen}
      {howOpen && (
        <HowToPlay
          onClose={() => setHowOpen(false)}
          onTutorial={() => {
            setHowOpen(false);
            change({ tutorialDone: false });
            go(`#/attack/${FIRST}`);
          }}
        />
      )}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      <CommendationToast queue={toasts} onDone={nextToast} />
    </GameContext.Provider>
  );
}
