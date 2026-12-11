// Rowing music: a recorded band loop (music.ts), or, until it has loaded, an original loop the game
// synthesises itself. Either way the tempo follows the target rate. One bar = one stroke: the kick lands on the catch, so at RATE 22
// the kick comes 22 times a minute and rowing to the music is rowing the call. A bar has 4 beats,
// so the music runs at 4 x the rate in beats per minute (rate 18 = 72 bpm, rate 30 = 120 bpm).
import { audio } from './mixer';
import { barOffset, loop, nearestAnchor, raceLoopName } from './music';

export interface BeatState {
  /** Strokes per minute to play at. Undefined: keep the last tempo. */
  rate?: number;
  /** Quiet moment (Freeze, the pause in Pause Drill): the loop fades almost to silence. */
  hush?: boolean;
  /** Everyone on target: add a bell sparkle on top. */
  sparkle?: boolean;
  finale?: boolean;
}

/** Music tempo for a rate, kept to a range that sounds like music (rate 14-40). */
export function barSeconds(rate: number): number {
  const r = Math.max(14, Math.min(40, rate));
  return 60 / r;
}

// An original 4-bar loop: bass roots and chord tones (C, G, A minor, F).
const ROOTS = [65.41, 49.0, 55.0, 43.65];
const CHORDS = [[261.6, 329.6, 392.0], [246.9, 293.7, 392.0], [261.6, 329.6, 440.0], [261.6, 349.2, 440.0]];
const BELLS = [1046.5, 1174.7, 1318.5, 1568.0];

type A = NonNullable<ReturnType<typeof audio>>;

function kick(a: A, t: number, vol: number) {
  const o = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g).connect(bus!);
  o.start(t);
  o.stop(t + 0.4);
}

let noiseBuf: AudioBuffer | null = null;
function hat(a: A, t: number, vol: number) {
  if (!noiseBuf) {
    noiseBuf = a.ctx.createBuffer(1, Math.ceil(a.ctx.sampleRate * 0.1), a.ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = a.ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = a.ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 7000;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  src.connect(f).connect(g).connect(bus!);
  src.start(t);
  src.stop(t + 0.08);
}

function note(a: A, freq: number, t: number, dur: number, type: OscillatorType, vol: number, cutoff = 1800) {
  const o = a.ctx.createOscillator();
  const f = a.ctx.createBiquadFilter();
  const g = a.ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(bus!);
  o.start(t);
  o.stop(t + dur + 0.05);
}

let timer: number | null = null;
let nextBar = 0;
let bar = 0;
let lastRate = 20;
/** The loop's own volume, between its notes and the music bus: muting it silences notes already scheduled. */
let bus: GainNode | null = null;

const HUSH_LEVEL = 0.06;

/** The recorded loop sits a little lower than the synthesised one (it is much fuller). */
const RECORDED_GAIN = 0.38;
/** Bells on top when everyone is on target: D major, to match the recorded loops. */
const SPARKLE = [1174.7, 1318.5, 1480.0, 1760.0];

interface Playing { src: AudioBufferSourceNode; gain: GainNode; name: string; anchor: number; speed: number }
let playing: Playing | null = null;

function fadeOut(a: A, p: Playing, t: number) {
  p.gain.gain.setValueAtTime(RECORDED_GAIN, t);
  p.gain.gain.linearRampToValueAtTime(0, t + 0.02);
  p.src.stop(t + 0.05);
}

/** Schedule one bar of the recorded loop at time t. False when the recording is not loaded yet. */
function recordedBar(a: A, t: number, rate: number): boolean {
  const anchor = nearestAnchor(rate);
  const name = raceLoopName(anchor);
  const buf = loop(name);
  // Load the neighbours too, so the next rate change is ready.
  void loop(raceLoopName(nearestAnchor(rate - 2)));
  void loop(raceLoopName(nearestAnchor(rate + 2)));
  if (!buf) {
    // Keep the old recording going at the new speed rather than dropping back to the synth.
    if (!playing) return false;
    const speed = rate / playing.anchor;
    if (speed !== playing.speed) { playing.src.playbackRate.setValueAtTime(speed, t); playing.speed = speed; }
    return true;
  }
  const speed = rate / anchor;
  if (playing && playing.name === name) {
    if (speed !== playing.speed) { playing.src.playbackRate.setValueAtTime(speed, t); playing.speed = speed; }
    return true;
  }
  // A different recording: start it on this bar, at the same place in the tune, and fade the old one.
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.playbackRate.value = speed;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(RECORDED_GAIN, t + 0.01);
  src.connect(gain).connect(bus!);
  src.start(t, barOffset(bar, anchor));
  if (playing) fadeOut(a, playing, t);
  playing = { src, gain, name, anchor, speed };
  return true;
}

function synthBar(a: A, t: number, len: number, sparkle: boolean) {
  const beat = len / 4;
  const i = bar % 4;
  kick(a, t, 0.9);                                     // the catch
  for (let b = 1; b < 4; b++) hat(a, t + b * beat, b === 2 ? 0.12 : 0.07);
  note(a, ROOTS[i], t, beat * 1.6, 'sawtooth', 0.22, 500);
  note(a, ROOTS[i], t + 2 * beat, beat * 1.2, 'sawtooth', 0.15, 500);
  for (const f of CHORDS[i]) note(a, f, t, len * 0.95, 'triangle', 0.035, 2400);
  if (sparkle) {
    note(a, BELLS[i], t, 0.5, 'triangle', 0.08, 6000);
    note(a, BELLS[(i + 2) % 4], t + 2 * beat, 0.4, 'triangle', 0.06, 6000);
  }
}

/**
 * Start the loop. getState is asked every 50 ms: quiet moments (Freeze, the pause in Pause Drill) fade
 * the loop down at once, while tempo and bells change on the next bar, so a new rate lands on a catch.
 */
export function startBeat(getState: () => BeatState) {
  const a = audio();
  if (!a || timer !== null) return;
  bus = a.ctx.createGain();
  bus.connect(a.music);
  nextBar = a.ctx.currentTime + 0.1;
  bar = 0;
  playing = null;
  let hushed = false;
  const schedule = () => {
    const st = getState();
    const hush = !!st.hush;
    if (hush !== hushed) {
      hushed = hush;
      bus!.gain.setTargetAtTime(hush ? HUSH_LEVEL : 1, a.ctx.currentTime, 0.03);
    }
    // Look 0.3 s ahead and schedule every bar that starts in that window (steady even if the page is busy).
    while (nextBar < a.ctx.currentTime + 0.3) {
      if (st.rate) lastRate = st.rate;
      const len = barSeconds(lastRate);
      const rate = 60 / len;
      const t = nextBar;
      if (recordedBar(a, t, rate)) {
        if (st.sparkle) {
          const beat = len / 4;
          note(a, SPARKLE[bar % 4], t, 0.5, 'triangle', 0.06, 6000);
          note(a, SPARKLE[(bar + 2) % 4], t + 2 * beat, 0.4, 'triangle', 0.045, 6000);
        }
      } else {
        synthBar(a, t, len, !!st.sparkle);
      }
      if (st.finale && !hush) {
        for (let i = 0; i < 4; i++) hat(a, t + (i + 0.5) * len / 4, 0.055 + i * 0.012);
      }
      nextBar += len;
      bar++;
    }
  };
  schedule();
  timer = window.setInterval(schedule, 50);
}

/** Stop at once: notes already scheduled for the rest of the bar are faded out and cut off too. */
export function stopBeat() {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  const a = audio();
  const old = bus;
  const rec = playing;
  bus = null;
  playing = null;
  if (!a || !old) return;
  old.gain.setTargetAtTime(0, a.ctx.currentTime, 0.02);
  if (rec) rec.src.stop(a.ctx.currentTime + 0.2);
  window.setTimeout(() => old.disconnect(), 200);
}
