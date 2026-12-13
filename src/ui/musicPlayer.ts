import { BAR, MUSIC_LAYERS, STEP, composeBar, type MusicEvent, type MusicLayer } from './music';
import { hiss, padNote, startDrone, struckNote, tick, type Drone } from './voices';

/**
 * Plays the score in music.ts through the Web Audio API, on the instruments
 * in voices.ts. It works on any audio context, including an offline one, so
 * the piece can be rendered and measured without being heard.
 *
 * Every layer has two gains in a row: `mix` is its level in the mixer, and
 * `mode` is how much of it the current screen wants (the tick and most of
 * the melody step back during a level).
 */
export class MusicPlayer {
  /** Everything the player makes, before the screen fade, the duck and the music volume. */
  readonly out: GainNode;
  private readonly ac: BaseAudioContext;
  private readonly noise: AudioBuffer;
  private readonly mix = {} as Record<MusicLayer, GainNode>;
  private readonly mode = {} as Record<MusicLayer, GainNode>;
  private readonly melodyIn: GainNode;
  private bar = 0;
  private nextBarAt = 0;
  private drone: Drone | null = null;

  constructor(ac: BaseAudioContext, noise: AudioBuffer, levels: Record<MusicLayer, number>) {
    this.ac = ac;
    this.noise = noise;
    this.out = ac.createGain();
    for (const layer of MUSIC_LAYERS) {
      const mix = ac.createGain();
      mix.gain.value = levels[layer];
      const mode = ac.createGain();
      mix.connect(mode).connect(this.out);
      this.mix[layer] = mix;
      this.mode[layer] = mode;
    }
    // The melody rings on in an echo, three steps behind and darker each time round.
    const echo = ac.createDelay(2);
    echo.delayTime.value = STEP * 3;
    const feedback = ac.createGain();
    feedback.gain.value = 0.36;
    const dark = ac.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 2000;
    const wet = ac.createGain();
    wet.gain.value = 0.5;
    this.melodyIn = ac.createGain();
    this.melodyIn.connect(this.mix.musicMelody);
    this.melodyIn.connect(echo);
    echo.connect(dark).connect(feedback).connect(echo);
    dark.connect(wet).connect(this.mix.musicMelody);
  }

  get running(): boolean {
    return this.drone !== null;
  }

  /** Begin the piece from its first bar. */
  /** `under` is the length of the crossfade it starts under, or 0 when it starts out of silence. */
  start(at: number, under = 0): void {
    if (this.drone) return;
    this.bar = 0;
    this.nextBarAt = at;
    // A low D, the D an octave under it, and the A above.
    this.drone = startDrone(this.ac, at, this.mix.musicDrone, { root: 73.42, sub: 36.71, fifth: 110 }, undefined, under);
  }

  /** Schedule every bar that starts before `until`. Call it often with a time a little ahead of now. */
  schedule(until: number): void {
    if (!this.drone) return;
    while (this.nextBarAt < until) {
      for (const e of composeBar(this.bar)) this.play(e, this.nextBarAt);
      this.bar++;
      this.nextBarAt += BAR;
    }
  }

  stop(at: number): void {
    this.drone?.stop(at);
    this.drone = null;
  }

  setMix(layer: MusicLayer, value: number): void {
    this.mix[layer].gain.setTargetAtTime(value, this.ac.currentTime, 0.03);
  }

  /** How much of a layer the current screen wants, 0 to 1. Changes take about a second. */
  setMode(layer: MusicLayer, value: number, timeConstant = 0.35): void {
    this.mode[layer].gain.setTargetAtTime(value, this.ac.currentTime, timeConstant);
  }

  private play(e: MusicEvent, barAt: number): void {
    const t = barAt + e.at;
    switch (e.kind) {
      case 'drone':
        this.drone?.cutoff.setTargetAtTime(e.cutoff, t, 3);
        this.drone?.fifth.setTargetAtTime(0.03 * e.fifth, t, 3);
        break;
      case 'pad':
        padNote(this.ac, t, e.freq, e.dur, 0.04 * e.gain, this.mix.musicPad);
        break;
      case 'note':
        struckNote(this.ac, t, e.freq, e.dur, 0.1 * e.gain, this.melodyIn);
        break;
      case 'tick':
        tick(this.ac, this.noise, t, this.mix.musicTick, { high: e.high, drain: e.drain, level: 0.12 * e.gain });
        break;
      case 'sweep':
        // The refresh: a breath of noise rising into the next window.
        hiss(this.ac, this.noise, t, this.mix.musicTick, { dur: e.dur, level: 0.035 * e.gain, from: 260, to: 2400, q: 1.2, swell: true });
        break;
    }
  }
}
