// All sound effects are synthesised with the Web Audio API (no audio files, no copyright issues).
import type { SfxName } from '../game/types';
import { audio } from './mixer';

type A = NonNullable<ReturnType<typeof audio>>;

/** A single tone with a quick attack and exponential fade. */
function tone(a: A, freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.5, slideTo?: number) {
  const o = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(a.sfx);
  o.start(start);
  o.stop(start + dur + 0.05);
}

/** Filtered noise burst (for whoosh, drum, cheer). */
function noise(a: A, start: number, dur: number, vol: number, filterFreq: number, q = 1, to?: number, out?: AudioNode) {
  const len = Math.ceil(a.ctx.sampleRate * dur);
  const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const f = a.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(filterFreq, start);
  if (to) f.frequency.exponentialRampToValueAtTime(to, start + dur);
  f.Q.value = q;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + dur * 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(out ?? a.sfx);
  src.start(start);
  src.stop(start + dur);
}

/** A small sleigh bell: a few bright, slightly detuned partials. */
function bell(a: A, start: number, base = 2600, vol = 0.15, out?: AudioNode) {
  for (const m of [1, 1.51, 2.03]) {
    const o = a.ctx.createOscillator();
    const g = a.ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = base * m * (1 + (Math.random() - 0.5) * 0.02);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol / m, start + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
    o.connect(g).connect(out ?? a.sfx);
    o.start(start);
    o.stop(start + 0.3);
  }
}

export function playSfx(name: SfxName) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + 0.01;
  switch (name) {
    case 'chime':
      // "Locked on!": two quick bright notes, clearly different from the countdown beeps.
      tone(a, 1318, t, 0.25, 'triangle', 0.35);
      tone(a, 1976, t + 0.08, 0.35, 'triangle', 0.3);
      break;
    case 'pop':
      tone(a, 500, t, 0.15, 'sine', 0.6, 1200);
      bell(a, t + 0.05, 3000, 0.1);
      break;
    case 'beep':
      tone(a, 660, t, 0.18, 'square', 0.25);
      break;
    case 'tick':
      tone(a, 1200, t, 0.05, 'square', 0.1);
      break;
    case 'go':
      // A bright two-note horn.
      tone(a, 523, t, 0.6, 'sawtooth', 0.25);
      tone(a, 784, t, 0.6, 'sawtooth', 0.2);
      tone(a, 1046, t, 0.6, 'square', 0.1);
      break;
    case 'bells':
      for (let i = 0; i < 6; i++) bell(a, t + i * 0.07 + Math.random() * 0.02, 2400 + Math.random() * 600);
      break;
    case 'whoosh':
      noise(a, t, 0.35, 0.4, 400, 0.8, 3000);
      break;
    case 'drumroll':
      for (let i = 0; i < 40; i++) noise(a, t + i * 0.05, 0.08, 0.25 + i * 0.006, 180, 0.7);
      break;
    case 'fanfare': {
      const notes = [523, 659, 784, 1046, 784, 1046];
      const times = [0, 0.15, 0.3, 0.45, 0.75, 0.9];
      notes.forEach((n, i) => tone(a, n, t + times[i], i === 5 ? 0.8 : 0.25, 'sawtooth', 0.18));
      break;
    }
    case 'whistle': {
      // A referee's whistle: a high tone with a fast trill, twice ("time's up!").
      for (const [start, dur] of [[0, 0.18], [0.24, 0.55]] as const) {
        const o = a.ctx.createOscillator();
        const lfo = a.ctx.createOscillator();
        const depth = a.ctx.createGain();
        const g = a.ctx.createGain();
        o.type = 'sine';
        o.frequency.value = 2300;
        lfo.frequency.value = 28;
        depth.gain.value = 180;
        lfo.connect(depth).connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t + start);
        g.gain.exponentialRampToValueAtTime(0.35, t + start + 0.02);
        g.gain.setValueAtTime(0.35, t + start + dur - 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
        o.connect(g).connect(a.sfx);
        o.start(t + start);
        lfo.start(t + start);
        o.stop(t + start + dur + 0.05);
        lfo.stop(t + start + dur + 0.05);
      }
      break;
    }
    case 'sync':
      // Everyone on target: a quick rising sparkle.
      [784, 988, 1175, 1568].forEach((f, i) => tone(a, f, t + i * 0.07, 0.3, 'triangle', 0.22));
      bell(a, t + 0.3, 3000, 0.12);
      break;
    case 'cheer':
      for (let i = 0; i < 8; i++) noise(a, t + i * 0.12, 0.9, 0.12, 900 + Math.random() * 1500, 3);
      break;
  }
}

// ---- Lobby jingle: a short, original bell pattern that loops quietly ----
let jingleTimer: number | null = null;

export function startJingle() {
  const a = audio();
  if (!a || jingleTimer !== null) return;
  // Original 8-step pattern (not a known tune), plus a little bell shake on the off-beats.
  const melody = [784, 0, 880, 784, 659, 0, 587, 659];
  const step = 0.3;
  const playBar = () => {
    const now = a.ctx.currentTime + 0.05;
    melody.forEach((f, i) => {
      if (f) bell(a, now + i * step, f * 2, 0.08, a.music);
      if (i % 2 === 1) bell(a, now + i * step, 3200, 0.03, a.music);
    });
  };
  playBar();
  jingleTimer = window.setInterval(playBar, melody.length * step * 1000);
}

export function stopJingle() {
  if (jingleTimer !== null) window.clearInterval(jingleTimer);
  jingleTimer = null;
}
