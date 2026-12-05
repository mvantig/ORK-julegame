// Recorded music: the race loop and the lobby loop, in a Christmas and a normal style.
// See src/assets/music/CREDITS.md for how they were made and their licences.
//
// The race loop has to follow the target rate (one bar = one stroke), so it was recorded at every
// even rate from 16 to 38. The game picks the nearest recording and plays it a little faster or
// slower (at most about 6%, under one semitone) to land exactly on the rate. Each file holds 8 bars.
// Files load only when first needed, so start-up stays quick; the synthesised music plays until then.
import { audio } from './mixer';

export type MusicStyle = 'christmas' | 'normal';

/** The rates the race loop was recorded at. */
export const ANCHORS = [16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38];
/** Bars in one race loop file. */
export const LOOP_BARS = 8;

const URLS = import.meta.glob('../assets/music/*.ogg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const urlFor = (name: string) => URLS[`../assets/music/${name}.ogg`];

let style: MusicStyle = 'christmas';
export function setMusicStyle(s: MusicStyle) { style = s; }
export function musicStyle(): MusicStyle { return style; }

/** The recording to use for a rate: the nearest one. */
export function nearestAnchor(rate: number): number {
  let best = ANCHORS[0];
  for (const a of ANCHORS) if (Math.abs(a - rate) < Math.abs(best - rate)) best = a;
  return best;
}

/** Where bar number `bar` starts inside a race loop recorded at `anchor`, in seconds of the file. */
export function barOffset(bar: number, anchor: number): number {
  return (((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS) * (60 / anchor);
}

export function raceLoopName(anchor: number, s: MusicStyle = style): string {
  return `race${s === 'christmas' ? '-xmas' : ''}-${anchor}`;
}
export function lobbyLoopName(s: MusicStyle = style): string {
  return s === 'christmas' ? 'lobby-xmas' : 'lobby';
}

const buffers = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<AudioBuffer | null>>();

/** Start loading a loop (once). Resolves to null if it cannot load; the synthesised music stays. */
export function loadLoop(name: string): Promise<AudioBuffer | null> {
  const ready = buffers.get(name);
  if (ready) return Promise.resolve(ready);
  const p = pending.get(name);
  if (p) return p;
  const a = audio();
  const url = urlFor(name);
  if (!a || !url) return Promise.resolve(null);
  const job = fetch(url)
    .then((r) => r.arrayBuffer())
    .then((b) => a.ctx.decodeAudioData(b))
    .then((buf) => { buffers.set(name, buf); return buf; })
    .catch(() => { pending.delete(name); return null; });
  pending.set(name, job);
  return job;
}

/** The loop if it is loaded; otherwise undefined (and it starts loading). */
export function loop(name: string): AudioBuffer | undefined {
  const b = buffers.get(name);
  if (!b) void loadLoop(name);
  return b;
}
