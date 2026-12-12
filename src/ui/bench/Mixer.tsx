import { useState } from 'react';
import { MIX, getMix, playBlip, setMix, sfx, startAmbient, stopAmbient, unlockAudio, type SoundName } from '../sound';
import { useGame } from '../game';
import { ShareButton } from './ShareButton';

/** What each sound is, and how to hear it. */
const SOUNDS: { name: SoundName; label: string; play: () => void }[] = [
  {
    name: 'hit',
    label: 'Hammer strike, rising as the lock bit drains',
    play: () => [0, 0.25, 0.5, 0.75, 1].forEach((d, i) => window.setTimeout(() => sfx.hit(d), i * 140)),
  },
  { name: 'leak', label: 'Charge leaking out of the neighbors', play: () => sfx.leak() },
  { name: 'refresh', label: 'Refresh sweeping the chip', play: () => sfx.refresh() },
  { name: 'flip', label: 'The lock bit flipping', play: () => sfx.flip() },
  { name: 'vault', label: 'The vault opening', play: () => sfx.vault() },
  { name: 'stamp', label: 'A stamp on the contract', play: () => sfx.stamp() },
  { name: 'star', label: 'Stars landing', play: () => [0, 1, 2].forEach((i) => window.setTimeout(() => sfx.star(i), i * 330)) },
  { name: 'fail', label: 'The vault held', play: () => sfx.fail() },
  { name: 'seat', label: 'The chip dropping into its socket', play: () => sfx.seat() },
  { name: 'power', label: 'An instrument powering on', play: () => sfx.power(2) },
  { name: 'click', label: 'A key on the deck', play: () => sfx.click() },
  { name: 'key', label: 'The paper tape printing', play: () => [0, 1, 2, 3, 4, 5].forEach((i) => window.setTimeout(() => sfx.key(), i * 70)) },
  { name: 'blip', label: 'Tutorial step', play: () => playBlip(700) },
  {
    name: 'hum',
    label: 'Bench hum (plays for four seconds)',
    play: () => {
      startAmbient();
      window.setTimeout(stopAmbient, 4000);
    },
  },
];

/**
 * A page for tuning the mix by ear: play each sound, set its level, then
 * copy the table into MIX in src/ui/sound.ts. Levels set here are also
 * remembered in this browser.
 */
export function Mixer() {
  const game = useGame();
  const [, redraw] = useState(0);
  const current = getMix();
  const changed = (name: SoundName, value: number) => {
    setMix(name, value);
    game.change({ mix: { ...game.settings.mix, [name]: value } });
    redraw((n) => n + 1);
  };
  const table = `export const MIX = {\n${(Object.keys(MIX) as SoundName[]).map((k) => `  ${k}: ${Number(current[k].toFixed(2))},`).join('\n')}\n};`;

  return (
    <article className="paper manual mixer">
      <div className="sheet-frame">
        <p className="manual-head">Service manual / appendix B: the mix</p>
        <h1 className="manual-title">Mixer</h1>
        <p className="manual-count">
          Play a sound, set its level, then copy the table into <code>MIX</code> in <code>src/ui/sound.ts</code>. 1 is the level it was designed
          at. Levels set here are also remembered in this browser.
        </p>

        <SoundSettings />

        <table className="mixer-table">
          <caption className="visually-hidden">Level of each sound</caption>
          <tbody>
            {SOUNDS.map((s) => (
              <tr key={s.name}>
                <th scope="row">
                  <code>{s.name}</code>
                  <span>{s.label}</span>
                </th>
                <td>
                  <input
                    id={`mix-${s.name}`}
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={current[s.name]}
                    aria-label={`${s.name} level`}
                    aria-valuetext={`${Math.round(current[s.name] * 100)} percent`}
                    onChange={(e) => changed(s.name, Number(e.target.value))}
                  />
                </td>
                <td className="mixer-val">{current[s.name].toFixed(2)}</td>
                <td>
                  <button
                    type="button"
                    className="key small"
                    onClick={() => {
                      unlockAudio();
                      s.play();
                    }}
                  >
                    Play
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="sheet-actions">
          <ShareButton text={table} />
          <button
            type="button"
            className="key"
            onClick={() => {
              for (const k of Object.keys(MIX) as SoundName[]) setMix(k, MIX[k]);
              game.change({ mix: {} });
              redraw((n) => n + 1);
            }}
          >
            Reset to the code
          </button>
        </div>
        <pre className="mixer-code">{table}</pre>
      </div>
    </article>
  );
}

/** Master volume and the hum switch. Used on the map and on the mixer page. */
export function SoundSettings() {
  const game = useGame();
  const { settings } = game;
  return (
    <div className="sound-settings">
      <div className="fader">
        <label className="engrave" htmlFor="volume">
          Volume
        </label>
        <input
          id="volume"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.volume}
          aria-valuetext={`${Math.round(settings.volume * 100)} percent`}
          onChange={(e) => game.change({ volume: Number(e.target.value) })}
          onPointerUp={() => sfx.click()}
        />
        <output htmlFor="volume">{Math.round(settings.volume * 100)}%</output>
      </div>
      <button type="button" className="toggle" role="switch" aria-checked={settings.hum} onClick={() => game.change({ hum: !settings.hum })}>
        <span className="engrave">Bench hum</span>
        <span className="toggle-track" aria-hidden="true">
          <i />
        </span>
        <span className="state">{settings.hum ? 'on' : 'off'}</span>
      </button>
      <button type="button" className="toggle" role="switch" aria-checked={!settings.muted} onClick={game.toggleSound}>
        <span className="engrave">Sound</span>
        <span className="toggle-track" aria-hidden="true">
          <i />
        </span>
        <span className="state">{settings.muted ? 'off' : 'on'}</span>
      </button>
    </div>
  );
}
