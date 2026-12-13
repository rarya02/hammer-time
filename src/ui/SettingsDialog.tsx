import { useState, type ReactNode } from 'react';
import { useGame } from './game';
import { Modal } from './Modal';
import { useReducedMotion } from './motion';
import { RUN_SPEEDS, type MotionSetting } from './settings';
import { sfx } from './sound';

interface FaderProps {
  id: string;
  label: string;
  value: number;
  /** What to show for the value, when "62%" is not it. */
  text?: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  /** Played when the fader is let go, so a new level can be heard. */
  onRelease?: () => void;
}

function Fader({ id, label, value, text, min = 0, max = 1, step = 0.05, onChange, onRelease }: FaderProps) {
  const shown = text ?? (value === 0 ? 'off' : `${Math.round(value * 100)}%`);
  return (
    <div className="fader">
      <label className="engrave" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text ?? (value === 0 ? 'off' : `${Math.round(value * 100)} percent`)}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onRelease}
        onKeyUp={onRelease}
      />
      <output htmlFor={id}>{shown}</output>
    </div>
  );
}

function Switch({ label, on, onChange, note }: { label: string; on: boolean; onChange: () => void; note?: string }) {
  return (
    <button type="button" className="toggle" role="switch" aria-checked={on} onClick={onChange}>
      <span className="engrave">{label}</span>
      <span className="toggle-track" aria-hidden="true">
        <i />
      </span>
      <span className="state">{note ?? (on ? 'on' : 'off')}</span>
    </button>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="settings-group sound-settings" aria-labelledby={id}>
      <h3 id={id} className="dymo small">
        {title}
      </h3>
      {children}
    </section>
  );
}

const MOTION: { value: MotionSetting; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'reduce', label: 'On' },
  { value: 'full', label: 'Off' },
];

/**
 * The one place for every setting: sound, display, game and about. Each
 * control is remembered and takes effect as it is moved. There is nothing to
 * save.
 */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = game.settings;
  const reduced = useReducedMotion();
  const [confirming, setConfirming] = useState(false);
  const speedIndex = Math.max(0, RUN_SPEEDS.indexOf(s.speed as (typeof RUN_SPEEDS)[number]));
  const leave = (hash: string) => {
    onClose();
    game.go(hash);
  };

  return (
    <Modal className="settings" labelledBy="settings-title" onClose={onClose}>
      <div className="settings-panel">
        <span className="screw tl" aria-hidden="true" />
        <span className="screw tr" aria-hidden="true" />
        <header className="settings-head">
          <h2 id="settings-title" className="dymo">
            Settings
          </h2>
          <p className="settings-note">Changes apply at once and are remembered.</p>
        </header>

        <div className="settings-groups">
          <Group id="settings-sound" title="Sound">
            <Fader id="volume" label="Volume" value={s.volume} onChange={(v) => game.change({ volume: v })} onRelease={() => sfx.click()} />
            <Fader id="music-volume" label="Music" value={s.music} onChange={(v) => game.change({ music: v })} />
            <Fader id="effects-volume" label="Effects" value={s.effects} onChange={(v) => game.change({ effects: v })} onRelease={() => sfx.hit(0.3)} />
            <Switch label="Bench hum" on={s.hum} onChange={() => game.change({ hum: !s.hum })} />
            <Switch label="Mute all" on={s.muted} onChange={game.toggleSound} />
          </Group>

          <Group id="settings-display" title="Display">
            <fieldset className="segmented">
              <legend className="engrave">Reduce motion</legend>
              <div className="segments">
                {MOTION.map((m) => (
                  <label key={m.value} className={s.motion === m.value ? 'on' : undefined}>
                    <input type="radio" name="motion" value={m.value} checked={s.motion === m.value} onChange={() => game.change({ motion: m.value })} />
                    {m.label}
                  </label>
                ))}
              </div>
              <p className="settings-hint" data-motion-now={reduced ? 'reduced' : 'full'}>
                {s.motion === 'system' ? `Following your device. Motion is ${reduced ? 'reduced' : 'on'}.` : `Overrides your device. Motion is ${reduced ? 'reduced' : 'on'}.`}
              </p>
            </fieldset>
            <Switch label="Screen shake" on={s.shake} onChange={() => game.change({ shake: !s.shake })} note={s.shake ? (reduced ? 'on, but motion is reduced' : 'on') : 'off'} />
          </Group>

          <Group id="settings-game" title="Game">
            <Fader
              id="run-speed"
              label="Default run speed"
              min={0}
              max={RUN_SPEEDS.length - 1}
              step={1}
              value={speedIndex}
              text={`${RUN_SPEEDS[speedIndex]} ticks per second`}
              onChange={(i) => game.change({ speed: RUN_SPEEDS[i] })}
            />
            <Switch label="Unlock all contracts" on={s.unlockAll} onChange={() => game.change({ unlockAll: !s.unlockAll })} />
            <div className="settings-row">
              <button type="button" className="key small" onClick={() => leave('#/intro')}>
                Replay the intro
              </button>
            </div>
            {confirming ? (
              <div className="settings-confirm" role="group" aria-label="Reset progress">
                <p>Erase every star, commendation and Field Manual entry? Sound and display settings are kept. This cannot be undone.</p>
                <div className="settings-row">
                  <button
                    type="button"
                    className="key small primary"
                    onClick={() => {
                      game.resetProgress();
                      leave('#/');
                    }}
                  >
                    Erase progress
                  </button>
                  <button type="button" className="key small" autoFocus onClick={() => setConfirming(false)}>
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <div className="settings-row">
                <button type="button" className="key small" onClick={() => setConfirming(true)}>
                  Reset progress
                </button>
              </div>
            )}
          </Group>

          <Group id="settings-about" title="About">
            <p className="settings-hint">A puzzle game about Rowhammer, a real hardware bug. The lab and the vendor are invented.</p>
            <ul className="settings-links">
              <li>
                <a href="#/how-real">How real is this?</a>
              </li>
              <li>
                <a href="https://github.com/rarya02/hammer-time">Source</a>
              </li>
              <li>
                <a href="#/mixer">Sound mixer</a>
              </li>
            </ul>
          </Group>
        </div>

        <div className="settings-foot">
          <button type="button" className="key" data-modal-focus onClick={onClose}>
            Done <kbd className="keycap">Esc</kbd>
          </button>
        </div>
      </div>
    </Modal>
  );
}
