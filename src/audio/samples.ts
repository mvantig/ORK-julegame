// Recorded sounds that ship with the game (no internet needed): one ready-mixed file per objective
// transition, timed to its animation, plus three real crowd cheers (small, big and Team cup). See
// src/assets/sfx/CREDITS.md for every source and its licence. They load once, as soon as sound is
// allowed (the first key press), and if one is not ready the synthesised version plays instead.
import { audio } from './mixer';
import sleigh from '../assets/sfx/transition-sleigh.ogg';
import snow from '../assets/sfx/transition-snow.ogg';
import gift from '../assets/sfx/transition-gift.ogg';
import stripes from '../assets/sfx/transition-stripes.ogg';
import final from '../assets/sfx/transition-final.ogg';
import cheer from '../assets/sfx/cheer.ogg';
import cheerBig from '../assets/sfx/cheer-big.ogg';
import cheerCup from '../assets/sfx/cheer-cup.ogg';
import beep from '../assets/sfx/beep.ogg';
import go from '../assets/sfx/go.ogg';
import chime from '../assets/sfx/chime.ogg';
import sync from '../assets/sfx/sync.ogg';
import whistle from '../assets/sfx/whistle.ogg';
import fanfare from '../assets/sfx/fanfare.ogg';
import fanfareXmas from '../assets/sfx/fanfare-xmas.ogg';
import drumroll from '../assets/sfx/drumroll.ogg';

export type SampleName = 'sleigh' | 'snow' | 'gift' | 'stripes' | 'final' | 'cheer' | 'cheerBig' | 'cheerCup'
  | 'beep' | 'go' | 'chime' | 'sync' | 'whistle' | 'fanfare' | 'fanfareXmas' | 'drumroll';
const URLS: Record<SampleName, string> = {
  sleigh, snow, gift, stripes, final, cheer, cheerBig, cheerCup,
  beep, go, chime, sync, whistle, fanfare, fanfareXmas, drumroll,
};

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

/**
 * Play a sample now. False when it is not loaded (yet), so the caller can fall back.
 * bus 'stinger' (transitions) is never turned down; 'sfx' (cheers) ducks under the voice, so a
 * winner's name is heard over the crowd and the crowd swells back up after it.
 */
export function playSample(name: SampleName, bus: 'stinger' | 'sfx' = 'stinger'): boolean {
  const a = audio();
  const buf = buffers.get(name);
  if (!a || !buf) return false;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  src.connect(bus === 'sfx' ? a.sfx : a.stinger);
  src.start(a.ctx.currentTime + 0.01);
  return true;
}
