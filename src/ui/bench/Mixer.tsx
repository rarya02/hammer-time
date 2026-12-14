import { useEffect, useState } from 'react';
import { CONTRACT_THEME, type ContractLayer, type ContractPhase, type ContractVariant } from '../contractMusic';
import { TITLE_THEME, type MusicLayer } from '../music';
import {
  MIX,
  getMix,
  playBlip,
  setContractIntensity,
  setContractMusic,
  setMix,
  setMusic,
  sfx,
  soloMusic,
  startAmbient,
  stopAmbient,
  unlockAudio,
  type AnyMusicLayer,
  type MusicState,
  type SoundName,
} from '../sound';
import { useGame } from '../game';
import { ShareButton } from './ShareButton';

/** "Drone, held chords, melody, tick": a list as a sentence. */
const list = (items: readonly string[]) => {
  const text = items.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** What each sound is, and how to hear it. */
const SOUNDS: { name: SoundName; label: string; play: () => void }[] = [
  {
    name: 'hit',
    label: 'A row opening, rising as the lock bit leaks',
    play: () => [0, 0.25, 0.5, 0.75, 1].forEach((d, i) => window.setTimeout(() => sfx.hit(d), i * 140)),
  },
  { name: 'leak', label: 'Charge leaking out of the neighbors', play: () => sfx.leak() },
  { name: 'refresh', label: 'Refresh sweeping the chip', play: () => sfx.refresh() },
  { name: 'flip', label: 'The lock bit flipping', play: () => sfx.flip() },
  { name: 'vault', label: 'The lock bit flipping', play: () => sfx.vault() },
  { name: 'stamp', label: 'A stamp on the contract', play: () => sfx.stamp() },
  { name: 'star', label: 'Stars landing', play: () => [0, 1, 2].forEach((i) => window.setTimeout(() => sfx.star(i), i * 330)) },
  { name: 'fail', label: 'The lock bit held', play: () => sfx.fail() },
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
  { name: 'hover', label: 'Title menu: arriving on an item', play: () => [0, 1, 2].forEach((i) => window.setTimeout(() => sfx.hover(), i * 160)) },
  { name: 'select', label: 'Title menu: choosing an item', play: () => sfx.select() },
  {
    name: 'attract',
    label: 'The chip behind the title: hammering, then the flip',
    play: () => {
      Array.from({ length: 14 }, (_, i) => window.setTimeout(() => sfx.attractHit(i / 14), i * 72));
      window.setTimeout(() => sfx.attractFlip(), 14 * 72);
    },
  },
  { name: 'fill', label: 'Intro: cells filling', play: () => [0, 2, 3, 6].forEach((n, i) => window.setTimeout(() => sfx.fill(n), i * 300)) },
];

/** The layers of the title theme. They are heard with the music playing, not one shot at a time. */
const LAYERS: { name: MusicLayer; label: string }[] = [
  { name: 'musicDrone', label: 'The low drone' },
  { name: 'musicPad', label: 'The chords under the melody' },
  { name: 'musicMelody', label: 'The melody and its echo' },
  { name: 'musicTick', label: 'The tick, and the sweep that closes each window' },
];

/** The layers of the contract music. They are heard with it playing, in whichever state is chosen. */
const BENCH_LAYERS: { name: ContractLayer; label: string }[] = [
  { name: 'benchDrone', label: 'The low drone. Its filter opens as the lock bit leaks' },
  { name: 'benchPad', label: 'The one held note of a run. Silent while planning' },
  { name: 'benchMelody', label: 'A struck note or two, now and then, and its echo' },
  { name: 'benchPulse', label: 'The pulse: two ticks a bar, and four during a run' },
  { name: 'benchTension', label: 'The pulse dividing as the lock bit leaks: eighths, then sixteenths and a thin held tone' },
  { name: 'benchResolve', label: 'The ending: struck notes climb the home chord on a win, a low note falls away on a failure' },
];
const VARIANTS: { value: ContractVariant; label: string }[] = [
  { value: 'attack', label: 'Act 1' },
  { value: 'defend', label: 'Act 2' },
  { value: 'wall', label: 'The Wall' },
];
const PHASES: { value: ContractPhase; label: string }[] = [
  { value: 'planning', label: 'Planning' },
  { value: 'running', label: 'Running' },
  { value: 'paused', label: 'Paused' },
  { value: 'won', label: 'Win' },
  { value: 'failed', label: 'Fail' },
];

/**
 * A page for tuning the mix by ear: play each sound, set its level, then
 * copy the table into MIX in src/ui/sound.ts. Levels set here are also
 * remembered in this browser.
 */
export function Mixer() {
  const game = useGame();
  const [, redraw] = useState(0);
  // The music is silent on this page until asked for, so the effects can be judged alone.
  const [playing, setPlaying] = useState<MusicState>('off');
  const [solo, setSolo] = useState<AnyMusicLayer | null>(null);
  const [variant, setVariant] = useState<ContractVariant>('attack');
  const [phase, setPhase] = useState<ContractPhase>('planning');
  const [intensity, setIntensity] = useState(0.5);
  const play = (state: MusicState) => {
    unlockAudio();
    setMusic(state);
    setPlaying(state);
  };
  const toggleSolo = (layer: AnyMusicLayer, piece: MusicState) => {
    const next = solo === layer ? null : layer;
    soloMusic(next);
    setSolo(next);
    // A layer is heard with its own piece playing.
    if (next && (piece === 'contract') !== (playing === 'contract')) play(piece);
    else if (next && playing === 'off') play(piece);
  };
  /** Play the contract music in one state. A win or a failure is heard from a run, so it starts from one. */
  const playContract = (v: ContractVariant, p: ContractPhase, x = intensity) => {
    setVariant(v);
    setPhase(p);
    if ((p === 'won' || p === 'failed') && (playing !== 'contract' || phase === p || v !== variant)) {
      setContractMusic(v, 'running');
      window.setTimeout(() => setContractMusic(v, p), playing === 'contract' && v === variant ? 60 : 2600);
    } else setContractMusic(v, p);
    setContractIntensity(x);
    play('contract');
  };
  useEffect(
    () => () => {
      soloMusic(null);
      setMusic('off');
    },
    [],
  );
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

        <p className="manual-count">
          The overall volume, the music volume and the effects volume are in{' '}
          <button type="button" className="linklike" onClick={game.openSettings}>
            Settings
          </button>
          .
        </p>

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

        <h2 className="sheet-h">Music</h2>
        <p className="manual-count">
          Two pieces. Play one, then the other, to hear them against each other. The overall music level is the Music slider in Settings.
        </p>
        <div className="mixer-compare" role="group" aria-label="Compare the two themes">
          <div className="mixer-theme">
            <button type="button" className="key" aria-pressed={playing === 'full'} onClick={() => play('full')}>
              Play title theme
            </button>
            <p>
              {TITLE_THEME.tonic} {TITLE_THEME.mode}, {Math.round(TITLE_THEME.bpm)} beats a minute. {list(TITLE_THEME.instruments)}. Title, map and reports.
            </p>
          </div>
          <div className="mixer-theme">
            <button type="button" className="key" aria-pressed={playing === 'contract'} onClick={() => playContract('attack', 'running')}>
              Play contract theme
            </button>
            <p>
              {CONTRACT_THEME.tonic} {CONTRACT_THEME.mode}, {Math.round(CONTRACT_THEME.bpm)} beats a minute. {list(CONTRACT_THEME.instruments)}. Contracts and the sandbox.
            </p>
          </div>
          <button type="button" className="key small" aria-pressed={playing === 'off'} onClick={() => play('off')}>
            Stop
          </button>
        </div>

        <h2 className="sheet-h">Title theme</h2>
        <p className="manual-count">
          Set each layer while it plays. Solo plays one layer alone. The page bed is what is left of the theme under a page: no tick, less melody,
          everything duller and quieter.
        </p>
        <div className="mixer-music" role="group" aria-label="Title theme">
          <button type="button" className="key small" aria-pressed={playing === 'bed'} onClick={() => play('bed')}>
            Play the page bed
          </button>
        </div>
        <table className="mixer-table">
          <caption className="visually-hidden">Level of each layer of the music</caption>
          <tbody>
            {LAYERS.map((l) => (
              <tr key={l.name}>
                <th scope="row">
                  <code>{l.name}</code>
                  <span>{l.label}</span>
                </th>
                <td>
                  <input
                    id={`mix-${l.name}`}
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={current[l.name]}
                    aria-label={`${l.name} level`}
                    aria-valuetext={`${Math.round(current[l.name] * 100)} percent`}
                    onChange={(e) => changed(l.name, Number(e.target.value))}
                  />
                </td>
                <td className="mixer-val">{current[l.name].toFixed(2)}</td>
                <td>
                  <button type="button" className="key small" aria-pressed={solo === l.name} onClick={() => toggleSolo(l.name, 'full')}>
                    Solo
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className="sheet-h">Contract music</h2>
        <p className="manual-count">
          Pick a variant and a state, then set each layer while it plays. Planning is the bed alone: the drone, two ticks a bar, and a
          struck note about every half a minute. Running adds the other two beats and one held note, and then follows the lock bit: move
          the slider to hear the pulse divide, the tick climb and the filters open as the bit gets close to flipping, and all of it let go
          when a refresh fills it back up. It gets tighter, not louder. Win and Fail play the ending from a run, and the planning version
          comes back by itself.
        </p>
        <div className="mixer-music" role="group" aria-label="Contract music variant">
          {VARIANTS.map((v) => (
            <button key={v.value} type="button" className="key small" aria-pressed={playing === 'contract' && variant === v.value} onClick={() => playContract(v.value, phase)}>
              {v.label}
            </button>
          ))}
        </div>
        <div className="mixer-music" role="group" aria-label="Contract music state">
          {PHASES.map((p) => (
            <button key={p.value} type="button" className="key small" aria-pressed={playing === 'contract' && phase === p.value} onClick={() => playContract(variant, p.value)}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="fader mixer-intensity">
          <label className="engrave" htmlFor="mix-intensity">
            Lock bit leaked
          </label>
          <input
            id="mix-intensity"
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={intensity}
            aria-valuetext={`${Math.round(intensity * 100)} percent of the way to the flip`}
            onChange={(e) => {
              const x = Number(e.target.value);
              setIntensity(x);
              setContractIntensity(x);
              if (playing !== 'contract' || phase !== 'running') playContract(variant, 'running', x);
            }}
          />
          <output htmlFor="mix-intensity">{Math.round(intensity * 100)}%</output>
        </div>
        <table className="mixer-table">
          <caption className="visually-hidden">Level of each layer of the contract music</caption>
          <tbody>
            {BENCH_LAYERS.map((l) => (
              <tr key={l.name}>
                <th scope="row">
                  <code>{l.name}</code>
                  <span>{l.label}</span>
                </th>
                <td>
                  <input
                    id={`mix-${l.name}`}
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={current[l.name]}
                    aria-label={`${l.name} level`}
                    aria-valuetext={`${Math.round(current[l.name] * 100)} percent`}
                    onChange={(e) => changed(l.name, Number(e.target.value))}
                  />
                </td>
                <td className="mixer-val">{current[l.name].toFixed(2)}</td>
                <td>
                  <button type="button" className="key small" aria-pressed={solo === l.name} onClick={() => toggleSolo(l.name, 'contract')}>
                    Solo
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
