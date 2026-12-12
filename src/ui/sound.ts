/**
 * Sound, synthesized with the Web Audio API. No audio files.
 *
 * Browsers only allow audio after a user gesture, so nothing is created
 * until unlockAudio() runs from the first pointer or key event. Every call
 * is safe when audio is missing, blocked or muted.
 */

let ctx: AudioContext | null = null;
let muted = false;

function context(): AudioContext | null {
  return ctx && ctx.state === 'running' && !muted ? ctx : null;
}

/** Call from a user gesture. Creates or resumes the audio context. */
export function unlockAudio(): void {
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}

/** A short interface blip: menu confirm, tutorial step, sound switched on. */
export function playBlip(frequency = 660, seconds = 0.07): void {
  const ac = context();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(frequency, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.05, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  } catch {
    // Audio is decoration. Never let it break play.
  }
}
