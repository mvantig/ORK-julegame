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
  // Prefer a clear English voice (Microsoft voices on Windows sound good).
  return (
    voices.find((v) => v.lang === 'en-GB' && /Microsoft/.test(v.name)) ??
    voices.find((v) => v.lang.startsWith('en') && /Microsoft/.test(v.name)) ??
    voices.find((v) => v.lang.startsWith('en'))
  );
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
  u.rate = 1.1;
  u.pitch = 1.05;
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
