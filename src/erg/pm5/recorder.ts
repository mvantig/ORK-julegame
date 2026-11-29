// Record & replay of raw PM5 packets.
// Recording: every packet from a real PM5 is kept with its arrival time, then saved as a JSON file.
// Replay: the same packets are fed through Pm5Decoder, in tests or in the browser,
// so we can check the parser against real data from Martyn's erg.

import type { RawPacket } from './adapter';
import { Pm5Decoder } from './decoder';
import { hexToDataView } from './parser';
import type { ErgSample, Slot, StrokeEvent } from '../types';

export interface Recording {
  format: 'ork-jule-erg-pm5-recording';
  version: 1;
  startedAt: string;   // ISO date
  label: string;       // e.g. "PM5 430123456"
  note?: string;
  packets: RawPacket[];
}

export class Recorder {
  packets: RawPacket[] = [];
  private t0 = 0;
  startedAt = '';
  active = false;

  start() {
    this.packets = [];
    this.t0 = performance.now();
    this.startedAt = new Date().toISOString();
    this.active = true;
  }

  add(p: { c: string; hex: string; t: number }) {
    if (!this.active) return;
    this.packets.push({ t: Math.round((p.t - this.t0) * 10) / 10, c: p.c, hex: p.hex });
  }

  stop(label: string): Recording {
    this.active = false;
    return { format: 'ork-jule-erg-pm5-recording', version: 1, startedAt: this.startedAt, label, packets: this.packets };
  }
}

/** Feed a recording through the decoder. Returns everything it produced. */
export function replay(rec: Recording, slot: Slot = 1) {
  const samples: ErgSample[] = [];
  const strokes: StrokeEvent[] = [];
  const dec = new Pm5Decoder(slot, (s) => samples.push(s), (e) => strokes.push(e));
  let last = 0;
  for (const p of rec.packets) {
    dec.handle(p.c, hexToDataView(p.hex), p.t);
    last = p.t;
  }
  dec.tick(last + 1000); // let the final stroke out
  return { samples, strokes, stats: dec.stats };
}

export function downloadJson(obj: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
