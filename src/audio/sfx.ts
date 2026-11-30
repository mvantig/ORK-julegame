// All sound effects are synthesised with the Web Audio API (no audio files, no copyright issues).
import type { SfxName } from '../game/types';
import { audio } from './mixer';
import { loadSamples, playSample } from './samples';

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

/** A volume and a stereo position (left -1 to right 1) that moves from one side to the other, into the sfx bus. */
function panner(a: A, start: number, dur: number, from: number, to: number, gain = 1): AudioNode {
  const g = a.ctx.createGain();
  g.gain.value = gain;
  const p = a.ctx.createStereoPanner();
  p.pan.setValueAtTime(from, start);
  p.pan.linearRampToValueAtTime(to, start + dur);
  g.connect(p).connect(a.sfx);
  return g;
}

/** Filtered noise with its own loudness curve: points are [seconds from start, volume]. */
function sweep(a: A, start: number, points: [number, number][], filterFrom: number, filterTo: number, q: number, out: AudioNode) {
  const dur = points[points.length - 1][0];
  const len = Math.ceil(a.ctx.sampleRate * dur);
  const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const f = a.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(filterFrom, start);
  f.frequency.exponentialRampToValueAtTime(filterTo, start + dur);
  f.Q.value = q;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  for (const [at, vol] of points) g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0001), start + at);
  src.connect(f).connect(g).connect(out);
  src.start(start);
  src.stop(start + dur);
}

/** A tone into any node (for panned sounds). */
function toneTo(a: A, out: AudioNode, freq: number, start: number, dur: number, type: OscillatorType, vol: number, slideTo?: number) {
  const o = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(out);
  o.start(start);
  o.stop(start + dur + 0.05);
}

// ---- Transition sounds. Each is timed to its CSS animation in styles.css ("Transitions"). ----

/** Sleigh (2.38 s, sleighFly): jingling bells that ride from left to right with the sleigh,
 *  loudest as it passes the middle (about 1.2 s), with a soft whoosh of air. */
function trSleigh(a: A, t: number) {
  const out = panner(a, t, 2.38, -0.9, 0.9, 2.2);
  for (let i = 0; i < 30; i++) {
    const at = i * 0.078 + Math.random() * 0.02;
    const near = 1 - Math.abs(at - 1.19) / 1.19;   // 0 at the edges, 1 in the middle
    bell(a, t + at, 2300 + Math.random() * 700, 0.05 + 0.14 * near, out);
  }
  sweep(a, t, [[0.3, 0.02], [1.19, 0.16], [2.38, 0.01]], 500, 2200, 0.7, out);
}

/** Snow burst (2.38 s, flakeOut): a sparkly upward shimmer as the flakes fly out, a cold wind,
 *  and a twinkle as the banner lands (about 0.8 s). */
function trSnow(a: A, t: number) {
  const out = panner(a, t, 0.01, 0, 0, 3.2);
  [1047, 1319, 1568, 2093, 2637, 3136].forEach((f, i) => toneTo(a, out, f, t + i * 0.045, 0.6, 'triangle', 0.14));
  sweep(a, t, [[0.25, 0.06], [1.1, 0.12], [2.38, 0.01]], 1800, 700, 2.5, out);
  sweep(a, t + 0.1, [[0.4, 0.04], [1.6, 0.06], [2.2, 0.01]], 3500, 1500, 4, out);
  for (const [at, f] of [[0.78, 2637], [0.86, 3136], [0.95, 3951], [1.5, 3136], [1.62, 3951], [1.9, 2637]] as const) bell(a, t + at, f, 0.1, out);
}

/** Present (2.09 s, giftDrop): a falling slide whistle, a thump when it lands (0.63 s), four little
 *  wobble knocks (1.0 to 1.32 s), then a pop and a party horn as it bursts into confetti (1.33 s). */
function trGift(a: A, t: number) {
  const out = panner(a, t, 0.01, 0, 0, 1.4);
  toneTo(a, out, 1700, t, 0.6, 'sine', 0.22, 450);
  toneTo(a, out, 140, t + 0.62, 0.22, 'sine', 0.7, 55);
  sweep(a, t + 0.62, [[0.02, 0.25], [0.15, 0.01]], 300, 150, 0.8, out);
  [1.0, 1.1, 1.21, 1.32].forEach((at, i) => toneTo(a, out, i % 2 ? 620 : 520, t + at, 0.07, 'square', 0.1));
  toneTo(a, out, 400, t + 1.33, 0.14, 'sine', 0.6, 1400);
  sweep(a, t + 1.33, [[0.02, 0.3], [0.25, 0.01]], 2500, 6000, 0.8, out);
  toneTo(a, out, 523, t + 1.4, 0.45, 'sawtooth', 0.12, 784);
  toneTo(a, out, 659, t + 1.4, 0.45, 'sawtooth', 0.08, 988);
  for (let i = 0; i < 8; i++) bell(a, t + 1.38 + i * 0.06, 2600 + Math.random() * 1200, 0.08, out);
}

/** Candy cane (2.28 s, wipe): a big swoosh that sweeps left to right with the stripes, fastest in the
 *  middle (1.14 s), with a run of xylophone plinks, one for each stripe going by. */
function trStripes(a: A, t: number) {
  const out = panner(a, t, 2.28, -0.9, 0.9, 3.4);
  sweep(a, t, [[0.4, 0.04], [1.14, 0.3], [1.9, 0.04], [2.28, 0.01]], 300, 3500, 0.9, out);
  const notes = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];
  notes.forEach((f, i) => toneTo(a, out, f * 2, t + 0.55 + i * 0.12, 0.18, 'triangle', 0.14));
}

/** Final objective (3.04 s): a drum roll that builds while the gold stripes sweep in, then a
 *  crash and a brass hit exactly as the banner pops to full size (35 %, about 1.06 s). */
function trFinal(a: A, t: number) {
  const out = panner(a, t, 0.01, 0, 0, 0.85);
  for (let i = 0; i < 20; i++) noise(a, t + i * 0.05, 0.08, 0.12 + i * 0.012, 180, 0.7, undefined, out);
  sweep(a, t + 1.04, [[0.03, 0.35], [1.6, 0.01]], 6000, 3000, 0.5, out);
  toneTo(a, out, 70, t + 1.04, 0.5, 'sine', 0.7, 40);
  for (const f of [392, 523, 659, 784]) toneTo(a, out, f, t + 1.06, 1.1, 'sawtooth', 0.12);
}

export function playSfx(name: SfxName) {
  const a = audio();
  if (!a) return;
  loadSamples();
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
    // Transitions: the recorded mix (src/assets/sfx), or the synthesised one if it has not loaded.
    case 'trSleigh': if (!playSample('sleigh')) trSleigh(a, t); break;
    case 'trSnow': if (!playSample('snow')) trSnow(a, t); break;
    case 'trGift': if (!playSample('gift')) trGift(a, t); break;
    case 'trStripes': if (!playSample('stripes')) trStripes(a, t); break;
    case 'trFinal': if (!playSample('final')) trFinal(a, t); break;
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
