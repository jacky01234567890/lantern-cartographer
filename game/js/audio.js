// audio.js — procedural WebAudio for Lantern Cartographer.
//
// No audio files: every sound is a few oscillators and a noise buffer shaped
// by envelopes. The context is created lazily on the first user gesture
// (browser autoplay rules), and a master mute is honoured everywhere.

let context = null;
let masterGain = null;
let muted = false;
let ambientNodes = null;

/** Create/resume the audio context. Safe to call on every gesture. */
export function ensureAudio() {
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!context) {
    context = new AudioCtor();
    masterGain = context.createGain();
    masterGain.gain.value = muted ? 0 : 0.5;
    masterGain.connect(context.destination);
  }
  if (context.state === 'suspended') context.resume();
  return context;
}

export function isMuted() {
  return muted;
}

/** Flip the master mute; returns the new muted state. */
export function toggleMute() {
  muted = !muted;
  if (masterGain && context) {
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.5, context.currentTime, 0.03);
  }
  return muted;
}

/** One enveloped oscillator note. */
function tone({ freq, endFreq = null, type = 'sine', start = 0, duration = 0.2, volume = 0.2 }) {
  if (!context || muted) return;
  const t0 = context.currentTime + start;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

/** A short filtered noise burst (footsteps, hedge rustle). */
function noiseBurst({ start = 0, duration = 0.08, volume = 0.08, lowpass = 900 }) {
  if (!context || muted) return;
  const t0 = context.currentTime + start;
  const length = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = context.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(masterGain);
  source.start(t0);
}

/** Soft stone footstep; pitch wanders a little so walking feels alive. */
export function playFootstep() {
  noiseBurst({ duration: 0.07, volume: 0.05, lowpass: 700 });
  tone({ freq: 120 + Math.random() * 30, endFreq: 70, type: 'triangle', duration: 0.07, volume: 0.04 });
}

/** Bumping into a hedge. */
export function playBump() {
  noiseBurst({ duration: 0.12, volume: 0.09, lowpass: 420 });
  tone({ freq: 82, endFreq: 55, type: 'triangle', duration: 0.14, volume: 0.08 });
}

/** Entering a dead end: a low thud and the lantern sputters. */
export function playDeadEnd() {
  tone({ freq: 98, endFreq: 49, type: 'sine', duration: 0.32, volume: 0.16 });
  noiseBurst({ start: 0.02, duration: 0.16, volume: 0.05, lowpass: 500 });
}

/** Pickup chime, pitched per kind. */
export function playPickup(kind) {
  const base = { oil: 523, thread: 587, compass: 659, star: 784 }[kind] || 587;
  tone({ freq: base, type: 'sine', duration: 0.16, volume: 0.14 });
  tone({ freq: base * 1.5, type: 'sine', start: 0.07, duration: 0.22, volume: 0.12 });
}

/** Compass pulse: a glassy ping that rings out. */
export function playCompass() {
  tone({ freq: 1318, type: 'sine', duration: 0.7, volume: 0.10 });
  tone({ freq: 1975, type: 'sine', start: 0.05, duration: 0.5, volume: 0.05 });
}

/** Thread spool unwinding. */
export function playThread() {
  noiseBurst({ duration: 0.18, volume: 0.04, lowpass: 2400 });
  tone({ freq: 880, endFreq: 1174, type: 'triangle', duration: 0.16, volume: 0.06 });
}

/** Low-oil warning sputter. */
export function playOilWarning() {
  tone({ freq: 220, endFreq: 160, type: 'square', duration: 0.09, volume: 0.035 });
  tone({ freq: 196, endFreq: 140, type: 'square', start: 0.13, duration: 0.09, volume: 0.035 });
}

/** Level complete: a small rising arpeggio over a warm pad note. */
export function playWin() {
  const notes = [523, 659, 784, 1046, 1318];
  notes.forEach((freq, i) => {
    tone({ freq, type: 'triangle', start: i * 0.11, duration: 0.5, volume: 0.13 });
  });
  tone({ freq: 261, type: 'sine', duration: 1.1, volume: 0.08 });
}

/** Oil ran out: the lantern dies. */
export function playFail() {
  tone({ freq: 392, endFreq: 98, type: 'triangle', duration: 0.9, volume: 0.14 });
  noiseBurst({ start: 0.1, duration: 0.4, volume: 0.04, lowpass: 300 });
}

/** UI click. */
export function playClick() {
  tone({ freq: 740, endFreq: 620, type: 'triangle', duration: 0.06, volume: 0.07 });
}

/**
 * A very quiet dusk pad: two detuned triangles through a slow filter LFO.
 * Started once, after the first gesture; stopped never (mute covers it).
 */
export function startAmbient() {
  if (!context || ambientNodes) return;
  const gain = context.createGain();
  gain.gain.value = 0.0;
  gain.gain.setTargetAtTime(0.035, context.currentTime, 2.5);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  const lfo = context.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = context.createGain();
  lfoGain.gain.value = 180;
  lfo.connect(lfoGain).connect(filter.frequency);
  const oscA = context.createOscillator();
  oscA.type = 'triangle';
  oscA.frequency.value = 196; // G3
  const oscB = context.createOscillator();
  oscB.type = 'triangle';
  oscB.frequency.value = 294; // D4
  oscA.connect(filter);
  oscB.connect(filter);
  filter.connect(gain).connect(masterGain);
  oscA.start();
  oscB.start();
  lfo.start();
  ambientNodes = { gain, oscA, oscB, lfo };
}
