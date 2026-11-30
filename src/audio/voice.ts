// Voice calls with the browser's built-in speech (Web Speech API, works offline on Windows).
// Calls are queued so they never talk over each other, and sound effects duck while speaking.
import { duck, volumes } from './mixer';

let preferredName = '';
const queue: string[] = [];
let speaking = false;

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

/** Say something. interrupt = drop anything still waiting and say this now. */
export function say(text: string, interrupt = false) {
  if (typeof speechSynthesis === 'undefined') return;
  if (interrupt) {
    queue.length = 0;
    speechSynthesis.cancel();
    speaking = false;
  }
  queue.push(text);
  if (!speaking) next();
}

function next() {
  const text = queue.shift();
  if (!text) {
    speaking = false;
    duck(false);
    return;
  }
  speaking = true;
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
  u.onstart = () => duck(true);
  u.onend = () => next();
  u.onerror = () => next();
  speechSynthesis.speak(u);
}

export function stopVoice() {
  queue.length = 0;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  speaking = false;
  duck(false);
}
