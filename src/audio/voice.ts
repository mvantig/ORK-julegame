// Voice calls. By default a recorded announcer says them: Santa, or an all-year announcer (see
// tools/audio/voice.py; free Kokoro voice, works offline). Anything never recorded, such as a
// player's name, is said by the computer's own voice (Web Speech API), and the 'computer' choice uses
// that voice for everything, as before. Calls are queued so they never talk over each other, and
// sound effects duck while the voice speaks.
import { clipSeconds } from './intro';
import { audio, duck, volumes } from './mixer';
import { planVoice, type VoicePart } from './voicePlan';
import type { VoicePack } from '../game/machine';

// ---- The recorded voices: one folder per voice, an index from line to file ----
const FILES = import.meta.glob('../assets/voice/*/*.ogg', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const INDEXES = import.meta.glob('../assets/voice/*/index.json', { import: 'default', eager: true }) as Record<string, Record<string, string>>;
const indexOf = (p: VoicePack) => INDEXES[`../assets/voice/${p}/index.json`];
const urlOf = (p: VoicePack, file: string) => FILES[`../assets/voice/${p}/${file}`];

let pack: VoicePack = 'santa';
let preferredName = '';
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const preloaded = new Set<VoicePack>();

export function setVoicePack(p: VoicePack) {
  pack = p;
}

/** Fetch and decode one recording (once). Null if it cannot be played: the computer voice steps in. */
function load(url: string | undefined): Promise<AudioBuffer | null> {
  const a = audio();
  if (!url || !a) return Promise.resolve(null);
  let b = buffers.get(url);
  if (!b) {
    b = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((d) => a.ctx.decodeAudioData(d))
      .catch(() => null);
    // A rolling cache keeps long sessions bounded even after switching packs.
    if (buffers.size >= 48) buffers.delete(buffers.keys().next().value!);
    buffers.set(url, b);
    void b.then(buf => { if (!buf && buffers.get(url) === b) buffers.delete(url); });
  }
  return b;
}

/** Load the common cues of the chosen voice in the background, so the first calls are not late. */
export function primeVoice(text: string) {
  if (pack === 'computer') return;
  for (const part of planVoice(text, indexOf(pack))) {
    if (part.kind === 'clip') void load(urlOf(pack, part.file));
  }
}

export function preloadVoice() {
  if (pack === 'computer' || preloaded.has(pack) || !audio()) return;
  const index = indexOf(pack);
  if (!index) return;
  preloaded.add(pack);
  const p = pack;
  let i = 0;
  const files = Object.entries(index).filter(([key]) =>
    /^(rate .* go|bonus round|time|and the winners|sleigh warm|here is the leaderboard)/.test(key)
  ).map(([, file]) => file).slice(0, 16);
  // A few at a time, so it never gets in the way of the game.
  const step = () => {
    for (const end = i + 8; i < end && i < files.length; i++) void load(urlOf(p, files[i]));
    if (i < files.length) setTimeout(step, 50);
  };
  step();
}

// ---- The computer's own voice ----
export function listVoices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis.getVoices();
}

export function setVoice(name: string) {
  preferredName = name;
}

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = listVoices();
  if (preferredName) {
    const v = voices.find((v) => v.name === preferredName);
    if (v) return v;
  }
  return bestVoice(voices);
}

/**
 * The most natural-sounding English voice on this laptop. Edge and Chrome offer "Natural" and Google
 * voices that sound far less robotic, but they need the internet: only use them when online, so the
 * calls never go silent at a club without wifi. Then Microsoft's built-in voices, then any English one.
 */
export function bestVoice(voices: SpeechSynthesisVoice[], online = typeof navigator === 'undefined' || navigator.onLine): SpeechSynthesisVoice | undefined {
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const score = (v: SpeechSynthesisVoice) => {
    let s = 0;
    const natural = /natural|neural/i.test(v.name);
    const google = /google/i.test(v.name);
    if (!v.localService && !online) return -100;      // needs the internet and we have none
    if (natural) s += 50;
    else if (google) s += 30;
    if (/microsoft/i.test(v.name)) s += 10;
    if (v.lang === 'en-GB') s += 5;
    if (v.localService) s += 2;                        // a tie goes to the voice that works offline
    return s;
  };
  return [...en].sort((a, b) => score(b) - score(a))[0];
}

// ---- The queue ----
interface Item { part: VoicePart; pack: VoicePack }
const queue: Item[] = [];
let speaking = false;
let current: AudioBufferSourceNode | null = null;
let generation = 0;   // goes up on every interrupt, so a late-loading clip from before is dropped

/** Is the voice still talking (or has more lines waiting)? */
export function voiceBusy(): boolean {
  return speaking || queue.length > 0;
}

/** Say something. interrupt = drop anything still waiting and say this now. */
export function say(text: string, interrupt = false) {
  if (interrupt) cut();
  const parts = pack === 'computer' ? [{ kind: 'tts' as const, text }] : planVoice(text, indexOf(pack));
  for (const part of parts) queue.push({ part, pack });
  if (!speaking) next();
}

function cut() {
  generation++;
  queue.length = 0;
  if (current) {
    current.onended = null;
    try { current.stop(); } catch { /* already stopped */ }
    current = null;
  }
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  speaking = false;
}

function next() {
  const item = queue.shift();
  if (!item) {
    speaking = false;
    duck(false);
    return;
  }
  speaking = true;
  if (item.part.kind === 'tts') {
    speak(item.part.text);
    return;
  }
  const { text, file } = item.part;
  const gen = generation;
  void load(urlOf(item.pack, file)).then((buf) => {
    if (gen !== generation) return;            // interrupted while loading
    const a = audio();
    if (!buf || !a) {
      speak(text);                             // the recording failed: the computer voice says it
      return;
    }
    const src = a.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(a.voice);
    src.onended = () => {
      if (current === src) current = null;
      next();
    };
    current = src;
    duck(true);
    src.start(a.ctx.currentTime + 0.01, 0, clipSeconds(item.pack, file, buf.duration));
  });
}

function speak(text: string) {
  if (typeof speechSynthesis === 'undefined') {
    next();
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  if (v) {
    u.voice = v;
    u.lang = v.lang;
  }
  // Natural voices already sound lively; the older robotic ones get a little more energy.
  const natural = !!v && /natural|neural|google/i.test(v.name);
  u.rate = natural ? 1.05 : 1.1;
  u.pitch = natural ? 1 : 1.05;
  u.volume = volumes.voice;
  // A call that was cut off ends with an error/end event later: it must not start the new queue.
  const gen = generation;
  u.onstart = () => duck(true);
  u.onend = () => gen === generation && next();
  u.onerror = () => gen === generation && next();
  speechSynthesis.speak(u);
}

export function stopVoice() {
  cut();
  duck(false);
}

/** True when the chosen voice has its recordings (so it works with no computer voices at all). */
export function recordedVoiceReady(p: VoicePack = pack): boolean {
  return p !== 'computer' && !!indexOf(p);
}
