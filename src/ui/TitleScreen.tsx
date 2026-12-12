import { useState } from 'react';
import { CHIPS, HANDLER, VENDOR } from '../game/story';
import { ATTACK_LEVELS, DEFEND_LEVELS } from '../levels';
import { HowToPlay } from './HowToPlay';
import type { Progress } from './progress';

interface Props {
  progress: Progress;
  muted: boolean;
  /** True while the guided first contract is still on offer. */
  tutorialPending: boolean;
  onToggleSound: () => void;
  onOpen: (hash: string) => void;
  onReplayTutorial: () => void;
}

interface Resume {
  hash: string;
  label: string;
}

/** The next contract the player has not closed, or null when there is nothing saved or nothing left. */
export function nextContract(progress: Progress): Resume | null {
  const all = [
    ...ATTACK_LEVELS.map((l, i) => ({ id: l.id, hash: `#/attack/${l.id}`, n: `Contract ${String(i + 1).padStart(2, '0')}` })),
    ...DEFEND_LEVELS.map((l, i) => ({ id: l.id, hash: `#/defend/${l.id}`, n: `Design ${String(i + 1).padStart(2, '0')}` })),
  ];
  if (!all.some((l) => progress[l.id]?.completed)) return null;
  const next = all.find((l) => !progress[l.id]?.completed);
  return next ? { hash: next.hash, label: `${next.n} / ${CHIPS[next.id]?.name ?? ''}` } : null;
}

export function TitleScreen({ progress, muted, tutorialPending, onToggleSound, onOpen, onReplayTutorial }: Props) {
  const [showHow, setShowHow] = useState(false);
  const hasSave = Object.values(progress).some((p) => p.completed);
  const resume = nextContract(progress);
  const first = ATTACK_LEVELS[0];
  const firstChip = CHIPS[first.id];
  // A new player goes straight to the guided first contract. Everyone else picks from the bench.
  const playNew = tutorialPending && !hasSave;

  return (
    <div className="title">
      <main id="main" className="title-main" tabIndex={-1}>
        <p className="vendor-tag">Red team contract / {VENDOR.full}</p>
        <h1 className="title-logo">
          Hammer <span>Time</span>
        </h1>
        <ul className="logo-bits" aria-hidden="true">
          <li>0</li>
          <li>1</li>
          <li>1</li>
          <li>0</li>
          <li>1</li>
          <li className="flipped">{'✕'}</li>
          <li>0</li>
          <li>1</li>
        </ul>
        <p className="pitch">Flip one bit you are never allowed to touch.</p>

        <nav className="title-menu" aria-label="Main menu">
          <button
            type="button"
            className="menu-btn primary"
            onClick={() => onOpen(playNew ? `#/attack/${first.id}` : '#/bench')}
          >
            Play <small>{playNew ? 'Contract 01' : 'the bench'}</small>
          </button>
          <button
            type="button"
            className="menu-btn"
            disabled={!hasSave}
            onClick={() => onOpen(resume ? resume.hash : '#/bench')}
          >
            Continue <small>{!hasSave ? 'no save yet' : resume ? resume.label : 'all contracts closed'}</small>
          </button>
          <button type="button" className="menu-btn" onClick={() => setShowHow(true)}>
            How to play <small>30 seconds</small>
          </button>
          <button type="button" className="menu-btn" role="switch" aria-checked={!muted} onClick={onToggleSound}>
            Sound <small className="state">{muted ? 'off' : 'on'}</small>
          </button>
        </nav>
        <p className="menu-links">
          <a href="#/how-real">How real is this?</a>
          <a href="https://github.com/rarya02/hammer-time">Source</a>
        </p>

        <div className="title-chip pkg" aria-hidden="true">
          <span className="pkg-notch" />
          <div className="silk">
            <span className="mark">{VENDOR.mark}</span>
            <span className="code">
              {firstChip.code} {firstChip.name}
            </span>
            <span className="spacer" />
            <span className="wide-only">512 bit DRAM / {firstChip.year} / vault grade</span>
          </div>
        </div>
      </main>

      <footer className="title-foot">
        <span className="parity">
          &gt; {HANDLER}: {hasSave ? 'Back again. The bench is how you left it.' : "You're late. The chip is already on the bench."}
        </span>
        <span>{VENDOR.full} is fictional. The bug is not.</span>
      </footer>

      {showHow && (
        <HowToPlay
          onClose={() => setShowHow(false)}
          onTutorial={() => {
            setShowHow(false);
            onReplayTutorial();
          }}
        />
      )}
    </div>
  );
}
