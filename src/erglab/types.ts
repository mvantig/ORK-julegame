// ErgLab: the flight recorder for Erg Party. See docs/ERGLAB.md.
// A session file is one header line plus one JSON line per entry: [t, type, data].
// t = whole milliseconds since the session started. Inputs are what the game is fed (enough to replay it);
// outputs are what the game did (so most questions need no replay, and a replay can be checked).

import type { PlayerSlot, Settings, Phase } from '../game/machine';
import type { PlanItem } from '../game/session';

export const ERGLAB_FORMAT = 'erg-party-erglab';
export const ERGLAB_VERSION = 1;

export interface ErgLabHeader {
  format: typeof ERGLAB_FORMAT;
  version: typeof ERGLAB_VERSION;
  id: string;
  /** Wall-clock start (ISO). Only used to name and sort files. */
  startedAt: string;
  /** performance.now() at the start: every recorded game time (ticks, strokes) is on this clock. */
  t0: number;
  /** Seed for the game's random choices from this moment on, so a replay makes the same picks. */
  seed: number;
  app: { version: string; built: string };
  device: { screenW: number; screenH: number; dpr: number; userAgent: string; host: string };
  heartRate: boolean;
  fast: boolean;
  /** The game as it stood when recording began (names already replaced). */
  start: {
    phase: Phase;
    phaseStartMs: number;
    settings: Settings;
    slots: PlayerSlot[];
    online: Record<number, boolean>;
    preparedPlan: PlanItem[] | null;
    bests: Record<string, number>;
    knownBaselines: Record<string, unknown>;
  };
}

/** Entry types. Inputs first, then outputs. */
export type EntryType =
  // ---- inputs ----
  | 'raw'    // raw PM5 packet {s: slot, c: characteristic, h: hex}
  | 'sample' // ErgSample handed to the game
  | 'stroke' // StrokeEvent handed to the game
  | 'k'      // game clock tick: data = nowMs
  | 'call'   // a game command {m: method, a: args}
  | 'vb'     // the game asked "is the voice still talking?": data = answer
  | 'state'  // personal bests and remembered warm-ups, just before a lobby/settings key press
  | 'key'    // a key press or release
  | 'ptr'    // a click or tap
  // ---- outputs ----
  | 'fx'     // effects the game sent out (sounds, voice lines, music, transitions)
  | 'phase'  // screen change, pause, round change
  | 'lanes'  // what each lane showed (once a second during a live round)
  | 'round'  // a finished round's record
  | 'final'  // the podium: totals, titles, team cup, CSV
  | 'conn'   // a PM5 connection status change
  | 'health' // once a second: packets per second per erg, slowest tick, dropped entries
  | 'err'    // a JavaScript error in the page
  | 'env'    // tab hidden/visible, internet on/off, ErgLab notes
  | 'end';   // the session ended: data = reason

export type Entry = [t: number, type: EntryType, data: unknown];

export interface SessionMeta {
  id: string;
  startedAt: string;
  endedAt?: string;
  status: 'recording' | 'done';
  /** Why it ended: back to lobby, podium left, app closed (recovered next start). */
  endReason?: string;
  entries: number;
  bytes: number;
  gameStarted: boolean;
  podium: boolean;
  ergs: number;
  pm5s: number;
  uploaded: boolean;
  uploadTries: number;
  header: ErgLabHeader;
}
