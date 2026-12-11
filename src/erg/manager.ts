// Keeps one erg adapter per slot and wires it to the game.
// Bots and the manual rower are simulated; a real PM5 uses Pm5BleAdapter (Web Bluetooth).

import type { GameMachine } from '../game/machine';
import { Pm5BleAdapter } from './pm5/adapter';
import { Recorder, downloadJson } from './pm5/recorder';
import type { SampleRateKey } from './pm5/uuids';
import { SimulatedErgAdapter } from './simulated';
import type { ErgAdapter, Slot } from './types';
import { SLOTS } from './types';

interface PacketStats {
  count: number;     // packets so far
  lastT: number;     // time of the last packet
  perSecond: number; // packets per second over the last second
  countAtLastSecond: number;
}

export class ErgManager {
  adapters: Record<number, ErgAdapter | null> = Object.fromEntries(SLOTS.map((s) => [s, null]));
  packets: Record<number, PacketStats> = {};
  recorder = new Recorder();
  recordingSlot: Slot | null = null;
  sampleRate: SampleRateKey = '500ms';
  /** Showing the PM5's own rate: strokes wait for the status packet that carries it. */
  pm5Rate = true;
  private packetsAt: Partial<Record<Slot, number>> = {};
  stale(slot: Slot, now: number) {
    return this.pm5(slot)?.status === 'connected' && now - (this.packetsAt[slot] ?? now) > 5000;
  }

  private lastSecond = 0;

  constructor(private game: GameMachine, private rng: () => number = Math.random) {}

  /** Make the adapters match the slot modes chosen in the lobby. */
  sync() {
    for (const slot of SLOTS) {
      const info = this.game.slotInfo(slot);
      const a = this.adapters[slot];
      const want = info.mode === 'bot' ? `bot:${info.botKind}` : info.mode;
      const have =
        a instanceof SimulatedErgAdapter ? (a.mode === 'manual' ? 'manual' : `bot:${a.mode}`) : a instanceof Pm5BleAdapter ? 'pm5' : 'off';
      if (want === have) continue;
      delete this.packetsAt[slot];
      a?.disconnect();
      this.adapters[slot] = null;
      if (info.mode === 'bot' || info.mode === 'manual') {
        const sim = new SimulatedErgAdapter(slot, info.mode === 'manual' ? 'manual' : info.botKind, this.rng);
        this.attach(slot, sim);
        void sim.connect();
      } else if (info.mode === 'pm5') {
        // Created but not connected: connecting needs a click (see connectPm5).
        const pm = new Pm5BleAdapter(slot, this.sampleRate, this.pm5Rate);
        pm.takenBy = (id) => SLOTS.find((o) => o !== slot && this.pm5(o)?.deviceId === id && this.pm5(o)?.status !== 'disconnected') ?? null;
        pm.rawListeners.push((p) => {
          if (this.adapters[slot] === pm) this.packetsAt[slot] = p.t;
          if (this.recordingSlot === slot) this.recorder.add(p);
        });
        this.attach(slot, pm);
      }
    }
  }

  private attach(slot: Slot, a: ErgAdapter) {
    this.adapters[slot] = a;
    this.packets[slot] = { count: 0, lastT: 0, perSecond: 0, countAtLastSecond: 0 };
    a.onSample((s) => {
      if (this.adapters[slot] !== a) return; // an old adapter we replaced
      this.count(slot, s.t);
      this.game.sample(s);
    });
    a.onStroke((e) => {
      if (this.adapters[slot] !== a) return;
      this.count(slot, e.t);
      this.game.stroke(e);
    });
  }

  private count(slot: Slot, t: number) {
    const p = this.packets[slot];
    p.count++;
    p.lastT = t;
  }

  /** "Connect erg" button: switch the slot to PM5 and open the Bluetooth chooser. Must run inside a click. */
  async connectPm5(slot: Slot): Promise<void> {
    if (this.game.slotInfo(slot).mode !== 'pm5') {
      this.game.setSlot(slot, { mode: 'pm5' });
      this.sync();
    }
    const a = this.adapters[slot];
    if (a instanceof Pm5BleAdapter) {
      if (a.status === 'lost') await a.reconnect();
      else await a.connect();
    }
  }

  /** Settings changed the PM5 update speed: tell every PM5 adapter, connected or not. */
  setSampleRate(key: SampleRateKey) {
    this.sampleRate = key;
    for (const slot of SLOTS) void this.pm5(slot)?.setSampleRate(key);
  }

  /** Settings changed which rate is shown: PM5 strokes wait for the monitor's rate, or not. */
  setRateSource(source: 'pm5' | 'instant') {
    this.pm5Rate = source === 'pm5';
    for (const slot of SLOTS) {
      const pm = this.pm5(slot);
      if (pm) pm.decoder.waitForStatus = this.pm5Rate;
    }
  }

  pm5(slot: Slot): Pm5BleAdapter | null {
    const a = this.adapters[slot];
    return a instanceof Pm5BleAdapter ? a : null;
  }

  manual(slot: Slot): SimulatedErgAdapter | null {
    const a = this.adapters[slot];
    return a instanceof SimulatedErgAdapter && a.mode === 'manual' ? a : null;
  }

  /** Start/stop recording raw packets from the first connected PM5. Saves a JSON file when stopped. */
  toggleRecording(): 'started' | 'saved' | 'no-pm5' {
    if (this.recorder.active) {
      const slot = this.recordingSlot!;
      const rec = this.recorder.stop(this.pm5(slot)?.label ?? 'PM5');
      this.recordingSlot = null;
      downloadJson(rec, `pm5-recording-${rec.startedAt.slice(0, 19).replace(/[:T]/g, '-')}.json`);
      return 'saved';
    }
    const slot = SLOTS.find((s) => this.pm5(s)?.status === 'connected');
    if (!slot) return 'no-pm5';
    this.recordingSlot = slot;
    this.recorder.start();
    return 'started';
  }

  /** Advance simulated rowers to nowMs, tell bots what the round is calling, and keep stats. */
  step(nowMs: number) {
    for (const slot of SLOTS) {
      const a = this.adapters[slot];
      if (a instanceof SimulatedErgAdapter) {
        a.setIntent(this.game.intent(slot), nowMs);
        a.step(nowMs);
      } else if (a instanceof Pm5BleAdapter) {
        a.step(nowMs);
        if (a.status !== 'connected') delete this.packetsAt[slot];
        else this.packetsAt[slot] ??= nowMs;
      }
      // Let the game know which slots are offline, so their lanes show "lost".
      this.game.setOnline(slot, !a || (a.status === 'connected' && !this.stale(slot, nowMs)));
    }
    if (nowMs - this.lastSecond >= 1000) {
      for (const slot of SLOTS) {
        const p = this.packets[slot];
        if (!p) continue;
        p.perSecond = ((p.count - p.countAtLastSecond) * 1000) / (nowMs - this.lastSecond || 1000);
        p.countAtLastSecond = p.count;
      }
      this.lastSecond = nowMs;
    }
  }
}
