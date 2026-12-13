import { BAR, MUSIC_LAYERS, STEP, composeBar, type MusicEvent, type MusicLayer } from './music';

/**
 * Plays the score in music.ts through the Web Audio API. It works on any
 * audio context, including an offline one, so the piece can be rendered and
 * measured without being heard.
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
  private drone: { cutoff: AudioParam; fifth: AudioParam; stop: (at: number) => void } | null = null;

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
  start(at: number): void {
    if (this.drone) return;
    this.bar = 0;
    this.nextBarAt = at;
    this.startDrone(at);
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

  /** The drone runs for as long as the music does: two detuned saws through a slow filter, a sub, and a fifth that comes and goes. */
  private startDrone(at: number): void {
    const ac = this.ac;
    const dest = this.mix.musicDrone;
    const rise = ac.createGain();
    rise.gain.setValueAtTime(0, at);
    rise.gain.linearRampToValueAtTime(1, at + 4);
    rise.connect(dest);

    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.7;
    lp.frequency.value = 190;
    const body = ac.createGain();
    body.gain.value = 0.085;
    lp.connect(body).connect(rise);
    const saws = [73.42, 73.42 * 1.0035].map((f) => {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(lp);
      return o;
    });
    const sub = ac.createOscillator();
    sub.frequency.value = 36.71;
    const subGain = ac.createGain();
    subGain.gain.value = 0.035;
    sub.connect(subGain).connect(rise);
    const fifth = ac.createOscillator();
    fifth.type = 'triangle';
    fifth.frequency.value = 110;
    const fifthGain = ac.createGain();
    fifthGain.gain.value = 0;
    fifth.connect(fifthGain).connect(rise);
    // The filter never sits still: a very slow wobble on top of where the section puts it.
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.045;
    const depth = ac.createGain();
    depth.gain.value = 40;
    lfo.connect(depth).connect(lp.frequency);

    const all = [...saws, sub, fifth, lfo];
    for (const o of all) o.start(at);
    this.drone = {
      cutoff: lp.frequency,
      fifth: fifthGain.gain,
      stop: (t) => {
        for (const o of all) o.stop(t);
        window.setTimeout(() => rise.disconnect(), Math.max(0, (t - ac.currentTime) * 1000) + 200);
      },
    };
  }

  private play(e: MusicEvent, barAt: number): void {
    const ac = this.ac;
    const t = barAt + e.at;
    switch (e.kind) {
      case 'drone':
        this.drone?.cutoff.setTargetAtTime(e.cutoff, t, 3);
        this.drone?.fifth.setTargetAtTime(0.03 * e.fifth, t, 3);
        break;
      case 'pad': {
        // A soft swell: slow in, held, slow out, overlapping the next chord.
        const attack = 1.8;
        const release = 2.6;
        const level = 0.04 * e.gain;
        const g = ac.createGain();
        // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
        g.gain.value = 0;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level, t + attack);
        g.gain.setValueAtTime(level, t + e.dur);
        g.gain.linearRampToValueAtTime(0, t + e.dur + release);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        lp.connect(g).connect(this.mix.musicPad);
        const tri = ac.createOscillator();
        tri.type = 'triangle';
        tri.frequency.value = e.freq;
        const saw = ac.createOscillator();
        saw.type = 'sawtooth';
        saw.frequency.value = e.freq * 1.003;
        const sawGain = ac.createGain();
        sawGain.gain.value = 0.3;
        tri.connect(lp);
        saw.connect(sawGain).connect(lp);
        for (const o of [tri, saw]) {
          o.start(t);
          o.stop(t + e.dur + release + 0.05);
        }
        break;
      }
      case 'note': {
        // A struck glass tone: a sine with a little triangle and an octave on top, dying away.
        const level = 0.1 * e.gain;
        const g = ac.createGain();
        // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
        g.gain.value = 0;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t + e.dur);
        g.connect(this.melodyIn);
        const parts: [OscillatorType, number, number][] = [
          ['sine', 1, 1],
          ['triangle', 1.002, 0.3],
          ['sine', 2, 0.1],
        ];
        for (const [type, ratio, amount] of parts) {
          const o = ac.createOscillator();
          o.type = type;
          o.frequency.value = e.freq * ratio;
          const og = ac.createGain();
          og.gain.value = amount;
          o.connect(og).connect(g);
          o.start(t);
          o.stop(t + e.dur + 0.05);
        }
        break;
      }
      case 'tick': {
        // The hammer, heard from across the room: a low thud that climbs as the window drains, and a dry click.
        const f = (e.high ? 118 : 84) + 44 * e.drain;
        const level = 0.12 * e.gain;
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * 1.5, t);
        o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.11);
        const g = ac.createGain();
        // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
        g.gain.value = 0;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g).connect(this.mix.musicTick);
        o.start(t);
        o.stop(t + 0.2);
        this.hiss(t, 0.022, level * 0.3, 1500 + 900 * e.drain, 1500 + 900 * e.drain, 3);
        break;
      }
      case 'sweep':
        // The refresh: a breath of noise rising into the next window.
        this.hiss(t, e.dur, 0.035 * e.gain, 260, 2400, 1.2, true);
        break;
    }
  }

  private hiss(t: number, dur: number, level: number, f0: number, f1: number, q: number, swell = false): void {
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain();
    // Silent until its envelope starts. At the default of 1 the first sample can get through as a pop.
    g.gain.value = 0;
    g.gain.setValueAtTime(0.0001, t);
    if (swell) {
      g.gain.exponentialRampToValueAtTime(level, t + dur * 0.85);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.exponentialRampToValueAtTime(level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    src.connect(bp).connect(g).connect(this.mix.musicTick);
    src.start(t, (t * 0.37) % 0.5);
    src.stop(t + dur + 0.03);
  }
}
