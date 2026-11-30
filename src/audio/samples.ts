// Recorded sounds that ship with the game (no internet needed): one ready-mixed file per objective
// transition. Each file is built from CC0 recordings and timed to its animation; see
// src/assets/sfx/CREDITS.md for every source and its licence. They load once, as soon as sound is
// allowed (the first key press), and if one is not ready the synthesised version plays instead.
import { audio } from './mixer';
import sleigh from '../assets/sfx/transition-sleigh.ogg';
import snow from '../assets/sfx/transition-snow.ogg';
import gift from '../assets/sfx/transition-gift.ogg';
import stripes from '../assets/sfx/transition-stripes.ogg';
import final from '../assets/sfx/transition-final.ogg';

export type SampleName = 'sleigh' | 'snow' | 'gift' | 'stripes' | 'final';
const URLS: Record<SampleName, string> = { sleigh, snow, gift, stripes, final };

const buffers = new Map<SampleName, AudioBuffer>();
let loading = false;

/** Start loading every sample (safe to call often; it only loads once). */
export function loadSamples() {
  const a = audio();
  if (!a || loading) return;
  loading = true;
  for (const [name, url] of Object.entries(URLS) as [SampleName, string][]) {
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => a.ctx.decodeAudioData(b))
      .then((buf) => { buffers.set(name, buf); })
      .catch(() => { /* the synthesised sound plays instead */ });
  }
}

/** Play a sample now. False when it is not loaded (yet), so the caller can fall back. */
export function playSample(name: SampleName): boolean {
  const a = audio();
  const buf = buffers.get(name);
  if (!a || !buf) return false;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  // Straight to the main output, not the sound-effects bus: transitions are the big moment and
  // should not be turned down while the voice speaks.
  src.connect(a.stinger);
  src.start(a.ctx.currentTime + 0.01);
  return true;
}
