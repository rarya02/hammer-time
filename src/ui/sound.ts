import { CONTRACT_LAYERS, RESULT_HOLD, contractMix, type ContractLayer, type ContractPhase, type ContractVariant } from './contractMusic';
import { ContractPlayer } from './contractPlayer';
import { MUSIC_LAYERS, type MusicLayer } from './music';
import { MusicPlayer } from './musicPlayer';

/**
 * Sound, synthesized with the Web Audio API. No audio files.
 *
 * Browsers only allow audio after a user gesture, so nothing is created
 * until unlockAudio() runs from the first pointer or key event. Every call
 * is safe when audio is missing, blocked or muted: sound is decoration and
 * must never break play.
 */

/**
 * THE MIX. One gain per sound, applied on top of its own envelope. 1 is the
 * level it was designed at, 0 silences it, 2 doubles it. Tune these by ear
 * with the mixer at #/mixer, which plays each sound and copies this table.
 */
export const MIX = {
  hit: 1,
  leak: 1,
  refresh: 1,
  flip: 1,
  vault: 1,
  stamp: 1,
  star: 1,
  fail: 1,
  seat: 1,
  power: 1,
  click: 1,
  key: 1,
  blip: 1,
  hum: 1,
  hover: 1,
  select: 1,
  attract: 1,
  fill: 1,
  musicDrone: 1,
  musicPad: 1,
  musicMelody: 1,
  musicTick: 1,
  benchDrone: 1,
  benchPad: 1,
  benchMelody: 1,
  benchPulse: 1,
  benchTension: 1,
  benchResolve: 1,
};

export type SoundName = keyof typeof MIX;

/** Overall level when the volume setting is at 100 percent. Leaves headroom for the limiter. */
const FULL = 0.9;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** Everything that is not music goes through here, so effects have a volume of their own. */
let fx: GainNode | null = null;
let analyser: AnalyserNode | null = null;
let noise: AudioBuffer | null = null;
let muted = false;
let volume = 0.8;
let effects = 1;
let humOn = true;
const mix: Record<SoundName, number> = { ...MIX };
const buses = new Map<SoundName, GainNode>();
let ambient: { gain: GainNode; stop: () => void } | null = null;
let ambientWanted = false;
let lastHit = 0;
let lastHover = 0;

/**
 * What the current screen wants from the music: the whole title theme, a
 * quiet bed of it under a page, the contract's own music, or nothing.
 */
export type MusicState = 'off' | 'full' | 'bed' | 'contract';
/** Any one layer of either piece. */
export type AnyMusicLayer = MusicLayer | ContractLayer;

/** How much of each layer is left in the bed. The tick goes: it belongs to the title. */
const BED: Record<MusicLayer, number> = { musicDrone: 0.85, musicPad: 0.8, musicMelody: 0.4, musicTick: 0 };
const BED_LEVEL = 0.5;
const BED_CUTOFF = 900;
const OPEN_CUTOFF = 16000;
/** The contract music at its loudest, against the title theme at 1. It stays under the effects. */
const CONTRACT_LEVEL = 0.7;
/** How far ahead of the clock bars are scheduled. Long enough to ride out a throttled timer. */
const MUSIC_AHEAD = 1.2;
/** Seconds for one piece to hand over to the other. */
export const CROSSFADE = 2.4;
/** How quickly a piece moves between its own levels: the theme and its bed, the phases of a contract. A time constant. */
const GLIDE = 0.55;
const FADE_POINTS = 65;
/** How quickly the run's grip on the contract music follows the lock bit. A time constant. */
const GLIDE_PRESSURE = 0.2;

/**
 * The shape of a crossfade, as gains over its length. It is equal power: the
 * piece coming in follows a sine and the one going out a cosine, so the
 * squares of the two always add up to one and the pair is as loud half way
 * as at either end. A piece cut off part way through its own fade in goes
 * out from wherever it had got to.
 */
export function fadeCurve(direction: 'in' | 'out', from = 1, points = FADE_POINTS): Float32Array {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const angle = (i / (points - 1)) * (Math.PI / 2);
    curve[i] = direction === 'in' ? Math.sin(angle) : from * Math.cos(angle);
  }
  return curve;
}

/** How far a fade in has got, as a gain, `elapsed` seconds after it began. */
export function fadeReached(elapsed: number): number {
  return Math.sin(Math.max(0, Math.min(1, elapsed / CROSSFADE)) * (Math.PI / 2));
}

let musicWanted: MusicState = 'off';
let musicVolume = 0.7;
let musicSolo: AnyMusicLayer | null = null;
let contractWanted: { variant: ContractVariant; phase: ContractPhase } = { variant: 'attack', phase: 'planning' };
let contractIntensity = 0;

/**
 * A piece of music on its way to the speakers: its player, a filter, its
 * level for the screen it is on, and the fader that brings it in and takes
 * it out.
 */
interface Deck<P> {
  player: P;
  filter: BiquadFilterNode;
  state: GainNode;
  fade: GainNode;
  /** When its fade in began, on the audio clock. */
  fadeAt: number;
  timer: number;
}
/** What both pieces share: the duck under loud effects, and the music volume. */
let musicBus: { duck: GainNode; vol: GainNode } | null = null;
let theme: Deck<MusicPlayer> | null = null;
/** Until when, on the audio clock, a piece that was taken off is still on its way out. */
let fadingUntil = 0;
let bench: (Deck<ContractPlayer> & { phase: ContractPhase | null; settled: boolean; back: number }) | null = null;

const isMusicLayer = (name: string): name is MusicLayer => (MUSIC_LAYERS as readonly string[]).includes(name);
const isContractLayer = (name: string): name is ContractLayer => (CONTRACT_LAYERS as readonly string[]).includes(name);

interface Out {
  ac: AudioContext;
  dest: AudioNode;
  t: number;
}

/** Each sound has its own gain stage, so the mix can change while sounds are playing. */
function bus(name: SoundName): GainNode | null {
  if (!ctx || !master) return null;
  let g = buses.get(name);
  if (!g) {
    g = ctx.createGain();
    g.gain.value = mix[name];
    if (name === 'attract') {
      // The chip behind the title is across the room: its sounds arrive dull.
      const far = ctx.createBiquadFilter();
      far.type = 'lowpass';
      far.frequency.value = 1100;
      g.connect(far).connect(fx ?? master);
    } else g.connect(fx ?? master);
    buses.set(name, g);
  }
  return g;
}

function out(name: SoundName): Out | null {
  if (!ctx || !master || ctx.state !== 'running' || muted || mix[name] <= 0) return null;
  const dest = bus(name);
  return dest ? { ac: ctx, dest, t: ctx.currentTime } : null;
}

function masterLevel(): number {
  return muted ? 0 : FULL * volume;
}

function applyMaster(): void {
  try {
    if (ctx && master) master.gain.setTargetAtTime(masterLevel(), ctx.currentTime, 0.02);
  } catch {
    // ignore
  }
}

/** Call from a user gesture. Creates or resumes the audio context. */
export function unlockAudio(): void {
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = masterLevel();
      fx = ctx.createGain();
      fx.gain.value = effects;
      fx.connect(master);
      // A limiter keeps fast hammering from clipping.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      master.connect(limiter).connect(analyser).connect(ctx.destination);
      const len = ctx.sampleRate;
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume().then(resumed);
    else resumed();
  } catch {
    ctx = null;
  }
}

/** Whatever was waiting for the audio context starts now. */
function resumed(): void {
  if (ambientWanted) startAmbient();
  syncMusic();
}

/** True once sound can actually be heard: the context exists and the browser has let it run. */
export function audioRunning(): boolean {
  return !!ctx && ctx.state === 'running';
}

// A tab nobody is looking at goes quiet, music and hum included, and picks up where it left off.
try {
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    try {
      if (document.hidden) void ctx.suspend();
      else void ctx.resume().then(resumed);
    } catch {
      // ignore
    }
  });
} catch {
  // No document: nothing to listen to.
}

export function setMuted(value: boolean): void {
  muted = value;
  applyMaster();
  syncMusic();
}

/** Master volume, 0 to 1. */
export function setVolume(value: number): void {
  volume = Math.max(0, Math.min(1, value));
  applyMaster();
}

/** Effects volume, 0 to 1, on top of the master volume: every sound that is not music. */
export function setEffectsVolume(value: number): void {
  effects = Math.max(0, Math.min(1, value));
  try {
    if (ctx && fx) fx.gain.setTargetAtTime(effects, ctx.currentTime, 0.02);
  } catch {
    // ignore
  }
}

/** The bench hum, on or off, separately from everything else. */
export function setHum(on: boolean): void {
  humOn = on;
  if (!on) {
    const wanted = ambientWanted;
    stopAmbient();
    ambientWanted = wanted;
  } else if (ambientWanted) startAmbient();
}

/** Change one sound's level in the mix, live. */
export function setMix(name: SoundName, value: number): void {
  mix[name] = Math.max(0, Math.min(2, value));
  try {
    if (isMusicLayer(name)) {
      theme?.player.setMix(name, mix[name]);
      return;
    }
    if (isContractLayer(name)) {
      bench?.player.setMix(name, mix[name]);
      return;
    }
    const g = buses.get(name);
    if (g && ctx) g.gain.setTargetAtTime(mix[name], ctx.currentTime, 0.02);
  } catch {
    // ignore
  }
}

export function getMix(): Record<SoundName, number> {
  return { ...mix };
}

export function isMuted(): boolean {
  return muted;
}

/** Peak of the current output, 0 to 1. Used to check in a browser that sound is really produced. */
export function audioLevel(): number {
  if (!analyser) return 0;
  const buf = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(buf);
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  return peak;
}

function safe(name: SoundName, fn: (o: Out) => void): void {
  const o = out(name);
  if (!o) return;
  try {
    fn(o);
  } catch {
    // ignore
  }
}

/** One oscillator with a pitch glide and a percussive envelope. */
function tone(
  o: Out,
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  gain: number,
  delay = 0,
  attack = 0.004,
): void {
  const t = o.t + delay;
  const osc = o.ac.createOscillator();
  const g = o.ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  // Silent until the envelope starts. At the default of 1 the first sample of a delayed sound can get through as a pop.
  g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(o.dest);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

/** A burst of filtered noise. */
function hiss(
  o: Out,
  filter: BiquadFilterType,
  f0: number,
  f1: number,
  dur: number,
  gain: number,
  delay = 0,
  q = 0.8,
): void {
  if (!noise) return;
  const t = o.t + delay;
  const src = o.ac.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const biq = o.ac.createBiquadFilter();
  biq.type = filter;
  biq.Q.value = q;
  biq.frequency.setValueAtTime(f0, t);
  biq.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = o.ac.createGain();
  g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(biq).connect(g).connect(o.dest);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.03);
}

// ------------------------------------------------------------------ music

/** Ask for the theme, its quiet bed, the contract music, or silence. It starts as soon as audio is allowed. */
export function setMusic(state: MusicState): void {
  musicWanted = state;
  syncMusic();
}

/** Which contract music, and where its run is. Heard while the screen asks for 'contract'. */
export function setContractMusic(variant: ContractVariant, phase: ContractPhase): void {
  contractWanted = { variant, phase };
  syncMusic();
}

/** How far the lock bit has leaked toward its flip, 0 to 1. The tension of a run follows it. */
export function setContractIntensity(value: number): void {
  const next = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  if (next === contractIntensity) return;
  contractIntensity = next;
  if (bench) applyBench();
}

/** Music volume, 0 to 1, on top of the master volume. */
export function setMusicVolume(value: number): void {
  musicVolume = Math.max(0, Math.min(1, value));
  syncMusic();
}

/** Hear one layer by itself, for the mixer. Null puts the others back. */
export function soloMusic(layer: AnyMusicLayer | null): void {
  musicSolo = layer;
  syncMusic();
}

export function musicState(): {
  wanted: MusicState;
  playing: boolean;
  solo: AnyMusicLayer | null;
  contract: { variant: ContractVariant; phase: ContractPhase; intensity: number; playing: boolean };
} {
  return { wanted: musicWanted, playing: theme !== null || bench !== null, solo: musicSolo, contract: { ...contractWanted, intensity: contractIntensity, playing: bench !== null } };
}

function syncMusic(): void {
  try {
    const can = !muted && musicVolume > 0 && !!ctx && ctx.state === 'running' && !!master && !!noise;
    const wantTheme = can && (musicWanted === 'full' || musicWanted === 'bed');
    const wantBench = can && musicWanted === 'contract';

    // The title theme. Leaving it fades it out, and it starts again from its quiet opening.
    if (!wantTheme) stopTheme();
    else {
      if (!theme) startTheme();
      if (theme && ctx) {
        const t = ctx.currentTime;
        const bed = musicWanted === 'bed';
        theme.state.gain.setTargetAtTime(bed ? BED_LEVEL : 1, t, GLIDE);
        theme.filter.frequency.setTargetAtTime(bed ? BED_CUTOFF : OPEN_CUTOFF, t, 0.4);
        for (const layer of MUSIC_LAYERS) {
          const want = musicSolo ? (layer === musicSolo ? 1 : 0) : bed ? BED[layer] : 1;
          theme.player.setMode(layer, want);
        }
      }
    }

    // The contract music. Each variant is its own piece, so another variant is another deck.
    if (bench && (!wantBench || bench.player.variant !== contractWanted.variant)) stopBench();
    if (wantBench) {
      if (!bench) startBench();
      if (bench) applyBench();
    }

    if (musicBus && ctx) musicBus.vol.gain.setTargetAtTime(musicVolume, ctx.currentTime, 0.05);
  } catch {
    // ignore
  }
}

/** The shared end of both decks. Made once and kept. */
function bus2(): { duck: GainNode; vol: GainNode } | null {
  if (!ctx || !master) return null;
  if (!musicBus) {
    const duck = ctx.createGain();
    const vol = ctx.createGain();
    vol.gain.value = musicVolume;
    duck.connect(vol).connect(master);
    musicBus = { duck, vol };
  }
  return musicBus;
}

function startTheme(): void {
  const out = bus2();
  if (!ctx || !noise || !out) return;
  const ac = ctx;
  const levels = Object.fromEntries(MUSIC_LAYERS.map((l) => [l, mix[l]])) as Record<MusicLayer, number>;
  const player = new MusicPlayer(ac, noise, levels);
  const under = crossing(ac) ? CROSSFADE : 0;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.5;
  filter.frequency.value = musicWanted === 'bed' ? BED_CUTOFF : OPEN_CUTOFF;
  const state = ac.createGain();
  state.gain.value = musicWanted === 'bed' ? BED_LEVEL : 1;
  const { fade, fadeAt } = fadeIn(ac);
  player.out.connect(filter).connect(state).connect(fade).connect(out.duck);
  player.start(ac.currentTime + 0.12, under);
  player.schedule(ac.currentTime + MUSIC_AHEAD);
  const timer = window.setInterval(() => {
    try {
      if (ac.state === 'running') player.schedule(ac.currentTime + MUSIC_AHEAD);
    } catch {
      // ignore
    }
  }, 200);
  theme = { player, filter, state, fade, fadeAt, timer };
}

/**
 * Whether a piece that starts now starts over another: one still playing, or
 * one on its way out. If so its drone is up from the first moment and the
 * fader alone brings it in, so the two cross at equal power. A piece that
 * starts out of silence keeps its own slow opening.
 */
function crossing(ac: AudioContext): boolean {
  return theme !== null || bench !== null || ac.currentTime < fadingUntil;
}

/** A fader for a piece that is starting: silent now, and all the way in after the crossfade. */
function fadeIn(ac: AudioContext): { fade: GainNode; fadeAt: number } {
  const fade = ac.createGain();
  fade.gain.value = 0;
  const fadeAt = ac.currentTime;
  try {
    fade.gain.setValueCurveAtTime(fadeCurve('in'), fadeAt, CROSSFADE);
  } catch {
    // A browser that will not take the curve still gets a fade, of the plainer kind.
    fade.gain.setTargetAtTime(1, fadeAt, CROSSFADE / 4);
  }
  return { fade, fadeAt };
}

function startBench(): void {
  const out = bus2();
  if (!ctx || !noise || !out) return;
  const ac = ctx;
  const levels = Object.fromEntries(CONTRACT_LAYERS.map((l) => [l, mix[l]])) as Record<ContractLayer, number>;
  const player = new ContractPlayer(ac, noise, levels, contractWanted.variant);
  const under = crossing(ac) ? CROSSFADE : 0;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.5;
  filter.frequency.value = contractMix('planning', 0, contractWanted.variant).cutoff;
  const state = ac.createGain();
  state.gain.value = 0;
  const { fade, fadeAt } = fadeIn(ac);
  player.out.connect(filter).connect(state).connect(fade).connect(out.duck);
  player.start(ac.currentTime + 0.12, under);
  player.schedule(ac.currentTime + MUSIC_AHEAD);
  const timer = window.setInterval(() => {
    try {
      if (ac.state === 'running') player.schedule(ac.currentTime + MUSIC_AHEAD);
    } catch {
      // ignore
    }
  }, 200);
  bench = { player, filter, state, fade, fadeAt, timer, phase: null, settled: false, back: 0 };
}

/** Put the contract music where the run is: its phase, and how close the lock bit is to flipping. */
function applyBench(): void {
  const b = bench;
  if (!b || !ctx) return;
  try {
    const { variant, phase } = contractWanted;
    const t = ctx.currentTime;
    const changed = b.phase !== phase;
    // The first mix after the deck starts is set at once: its fader is what brings it in.
    const first = b.phase === null;
    if (changed) {
      window.clearTimeout(b.back);
      b.settled = false;
      const from = b.phase;
      b.phase = phase;
      // A run that has just ended resolves or drops out, and the planning bed comes back by itself.
      if ((phase === 'won' || phase === 'failed') && from !== null) {
        b.player.resolve(phase, t + 0.05);
        b.back = window.setTimeout(() => {
          if (bench !== b) return;
          b.settled = true;
          applyBench();
        }, RESULT_HOLD[phase] * 1000);
      } else if (phase === 'won' || phase === 'failed') b.settled = true;
    }
    const over = phase === 'won' || phase === 'failed';
    const m = contractMix(over && b.settled ? 'planning' : phase, contractIntensity, variant);
    // A phase change is a move of the whole mix. A change of tension alone is quicker, and quickest when it lets go.
    const fade = changed ? (phase === 'failed' ? 0.08 : 0.35) : over && b.settled ? 0.9 : 0.22;
    if (first) b.state.gain.setValueAtTime(CONTRACT_LEVEL * m.level, t);
    else b.state.gain.setTargetAtTime(CONTRACT_LEVEL * m.level, t, changed ? Math.max(fade, 0.2) : 0.3);
    b.filter.frequency.setTargetAtTime(m.cutoff, t, first ? 0.01 : 0.4);
    for (const layer of CONTRACT_LAYERS) {
      const want = musicSolo ? (layer === musicSolo ? 1 : 0) : m.layers[layer];
      b.player.setMode(layer, want, first ? 0.01 : fade);
    }
    // Heard alone in the mixer, the tension opens with the slider and not only near the flip.
    const alone = musicSolo === 'benchTension';
    b.player.setPressure({ run: m.run, tight: alone ? Math.max(m.tight, contractIntensity) : m.tight, edge: alone ? Math.max(m.edge, contractIntensity) : m.edge, bright: m.bright }, first ? 0.01 : GLIDE_PRESSURE);
  } catch {
    // ignore
  }
}

function fadeOut(deck: Deck<MusicPlayer | ContractPlayer>): void {
  if (!ctx) return;
  try {
    window.clearInterval(deck.timer);
    const t = ctx.currentTime;
    const g = deck.fade.gain;
    // Out from wherever its own fade in had got to, on the other half of the same curve.
    const reached = fadeReached(t - deck.fadeAt);
    g.cancelScheduledValues(t);
    try {
      g.setValueCurveAtTime(fadeCurve('out', reached), t, CROSSFADE);
    } catch {
      g.setTargetAtTime(0, t, CROSSFADE / 4);
    }
    fadingUntil = t + CROSSFADE;
    deck.player.stop(t + CROSSFADE + 0.3);
    window.setTimeout(
      () => {
        try {
          deck.fade.disconnect();
        } catch {
          // ignore
        }
      },
      CROSSFADE * 1000 + 600,
    );
  } catch {
    // ignore
  }
}

function stopTheme(): void {
  const deck = theme;
  theme = null;
  if (deck) fadeOut(deck);
}

function stopBench(): void {
  const deck = bench;
  bench = null;
  if (!deck) return;
  window.clearTimeout(deck.back);
  fadeOut(deck);
}

/** Pull the music down under something that matters (a flip, a stamp, a failed run) and let it back up. */
export function duckMusic(seconds = 1): void {
  if (!musicBus || !ctx) return;
  try {
    const g = musicBus.duck.gain;
    const t = ctx.currentTime;
    if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(t);
    else g.cancelScheduledValues(t);
    g.setTargetAtTime(0.22, t, 0.04);
    g.setTargetAtTime(1, t + seconds, 0.6);
  } catch {
    // ignore
  }
}

/** A short interface blip: tutorial steps, sound switched on. */
export function playBlip(frequency = 660, seconds = 0.07): void {
  safe('blip', (o) => tone(o, 'square', frequency, frequency, seconds, 0.04));
}

export const sfx = {
  /**
   * One hammer strike. `drain` is how far the lock bit has drained (0 full,
   * 1 at the flip line): the pitch climbs with it. Strikes closer together
   * than the ear can separate get quieter, so high speed blends into a buzz.
   */
  hit(drain: number): void {
    safe('hit', (o) => {
      const now = o.t;
      const gap = now - lastHit;
      lastHit = now;
      const d = Math.max(0, Math.min(1, drain));
      const vol = gap < 0.03 ? 0.09 : gap < 0.07 ? 0.16 : 0.26;
      const f = 96 + 300 * d * d + 120 * d;
      tone(o, 'triangle', f * 1.9, f, 0.07, vol);
      tone(o, 'sine', f * 0.5, f * 0.36, 0.09, vol * 0.9);
      hiss(o, 'bandpass', 1800 + 3200 * d, 900, 0.03, vol * 0.5, 0, 2);
    });
  },
  /** Charge leaking out of the neighbors: a few dry crackles. */
  leak(amount = 1): void {
    safe('leak', (o) => {
      const n = 2 + Math.round(Math.random() * 2);
      for (let i = 0; i < n; i++) hiss(o, 'highpass', 5200 + Math.random() * 3000, 4000, 0.012, 0.035 * amount, 0.01 + Math.random() * 0.07, 3);
    });
  },
  /** The refresh sweeping the chip and topping every cell back up. */
  refresh(): void {
    safe('refresh', (o) => {
      hiss(o, 'bandpass', 260, 3400, 0.42, 0.5, 0, 1.4);
      tone(o, 'sine', 520, 1040, 0.36, 0.12, 0.02, 0.08);
    });
  },
  /** The lock bit gives way. */
  flip(): void {
    safe('flip', (o) => {
      duckMusic(0.9);
      hiss(o, 'highpass', 1400, 600, 0.22, 0.45);
      tone(o, 'sawtooth', 1500, 70, 0.26, 0.2);
      tone(o, 'sine', 120, 38, 0.4, 0.5);
      hiss(o, 'highpass', 6000, 3000, 0.5, 0.08, 0.08, 2);
    });
  },
  /** The vault opening after the flip: a rising run over a low rumble. */
  vault(): void {
    safe('vault', (o) => {
      duckMusic(1.8);
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        tone(o, 'triangle', f, f, 0.5, 0.18, 0.1 + i * 0.085, 0.01);
        tone(o, 'sine', f * 2, f * 2, 0.3, 0.055, 0.1 + i * 0.085, 0.01);
      });
      hiss(o, 'lowpass', 180, 90, 0.9, 0.3, 0.05);
    });
  },
  /** A rubber stamp hitting paper. */
  stamp(): void {
    safe('stamp', (o) => {
      duckMusic(0.7);
      tone(o, 'sine', 110, 42, 0.2, 0.9);
      hiss(o, 'lowpass', 900, 200, 0.07, 0.5);
      hiss(o, 'bandpass', 2600, 1800, 0.03, 0.12, 0.005, 2);
    });
  },
  /** A star landing. Each one a step higher. */
  star(index: number): void {
    safe('star', (o) => {
      duckMusic(0.5);
      const f = [880, 1108.7, 1318.5][Math.max(0, Math.min(2, index))];
      tone(o, 'triangle', f, f, 0.5, 0.22, 0, 0.003);
      tone(o, 'sine', f * 2.01, f * 2.01, 0.3, 0.07, 0, 0.003);
      hiss(o, 'highpass', 7000, 5000, 0.04, 0.05);
    });
  },
  /** The run ended with the vault still shut. */
  fail(): void {
    safe('fail', (o) => {
      duckMusic(1.3);
      tone(o, 'triangle', 196, 185, 0.28, 0.24);
      tone(o, 'triangle', 146.8, 130, 0.5, 0.27, 0.22);
    });
  },
  /** The chip dropping into its socket. */
  seat(): void {
    safe('seat', (o) => {
      tone(o, 'sine', 150, 60, 0.14, 0.6);
      hiss(o, 'lowpass', 1200, 300, 0.05, 0.4);
      hiss(o, 'bandpass', 3200, 2400, 0.02, 0.15, 0.09, 3);
    });
  },
  /** An instrument powering on: a relay click and a short rising hum. */
  power(step = 0): void {
    safe('power', (o) => {
      hiss(o, 'bandpass', 2400, 1600, 0.015, 0.3, 0, 4);
      tone(o, 'sine', 55 + step * 12, 110 + step * 24, 0.35, 0.16, 0.01, 0.1);
    });
  },
  /** A button on the deck. */
  click(): void {
    safe('click', (o) => {
      hiss(o, 'bandpass', 1900, 1200, 0.02, 0.22, 0, 3);
      tone(o, 'sine', 180, 120, 0.04, 0.12);
    });
  },
  /** One character on the handler's paper tape. */
  key(): void {
    safe('key', (o) => hiss(o, 'bandpass', 3400 + Math.random() * 600, 2600, 0.012, 0.03, 0, 5));
  },
  /** The pointer or the keyboard arriving on a menu item: barely there. */
  hover(): void {
    safe('hover', (o) => {
      if (o.t - lastHover < 0.06) return;
      lastHover = o.t;
      hiss(o, 'bandpass', 3200, 2600, 0.012, 0.05, 0, 4);
      tone(o, 'sine', 1250, 1000, 0.03, 0.025);
    });
  },
  /** A menu item chosen: the deck key, with a short rising tone behind it. */
  select(): void {
    safe('select', (o) => {
      hiss(o, 'bandpass', 1900, 1200, 0.02, 0.24, 0, 3);
      tone(o, 'sine', 180, 120, 0.05, 0.14);
      tone(o, 'triangle', 660, 990, 0.1, 0.07, 0.02, 0.01);
    });
  },
  /** The chip behind the title being hammered: the strike, from across the room. */
  attractHit(drain: number): void {
    safe('attract', (o) => {
      const d = Math.max(0, Math.min(1, drain));
      const f = 96 + 300 * d * d + 120 * d;
      tone(o, 'triangle', f * 1.9, f, 0.07, 0.11);
      tone(o, 'sine', f * 0.5, f * 0.36, 0.09, 0.1);
    });
  },
  /** The same chip's lock bit giving way. */
  attractFlip(): void {
    safe('attract', (o) => {
      tone(o, 'sawtooth', 1100, 70, 0.26, 0.12);
      tone(o, 'sine', 120, 38, 0.4, 0.3);
      hiss(o, 'lowpass', 900, 300, 0.3, 0.12);
    });
  },
  /** A bucket filling, in the intro. Each one a little higher. A negative index is a bucket left empty. */
  fill(index: number): void {
    safe('fill', (o) => {
      if (index < 0) {
        tone(o, 'sine', 170, 120, 0.07, 0.07);
        return;
      }
      const f = 400 + index * 42;
      tone(o, 'sine', f, f * 1.9, 0.11, 0.12, 0, 0.012);
      tone(o, 'triangle', f * 2, f * 2.6, 0.07, 0.03, 0.03);
    });
  },
};

/** A quiet bench hum under everything: mains, a fan, the tubes. */
export function startAmbient(): void {
  ambientWanted = true;
  if (!humOn || ambient || !ctx || !master || !noise || ctx.state !== 'running') return;
  const hum = bus('hum');
  if (!hum) return;
  try {
    const ac = ctx;
    const gain = ac.createGain();
    gain.gain.value = 0.0001;
    gain.gain.exponentialRampToValueAtTime(1, ac.currentTime + 1.5);
    const a = ac.createOscillator();
    a.frequency.value = 50;
    const b = ac.createOscillator();
    b.frequency.value = 100.4;
    const ga = ac.createGain();
    ga.gain.value = 0.016;
    const gb = ac.createGain();
    gb.gain.value = 0.006;
    const fan = ac.createBufferSource();
    fan.buffer = noise;
    fan.loop = true;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const gf = ac.createGain();
    gf.gain.value = 0.012;
    // A slow wobble, so the hum breathes instead of droning.
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.13;
    const gl = ac.createGain();
    gl.gain.value = 0.004;
    lfo.connect(gl).connect(gf.gain);
    a.connect(ga).connect(gain);
    b.connect(gb).connect(gain);
    fan.connect(lp).connect(gf).connect(gain);
    gain.connect(hum);
    a.start();
    b.start();
    fan.start();
    lfo.start();
    ambient = {
      gain,
      stop: () => {
        for (const n of [a, b, fan, lfo]) n.stop();
        gain.disconnect();
      },
    };
  } catch {
    ambient = null;
  }
}

export function stopAmbient(): void {
  ambientWanted = false;
  const amb = ambient;
  ambient = null;
  if (!amb || !ctx) return;
  try {
    amb.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
    window.setTimeout(amb.stop, 900);
  } catch {
    // ignore
  }
}
