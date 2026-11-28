// Keeps one erg adapter per slot and wires it to the game.
// Bots and the manual rower are simulated; real PM5s arrive in milestone 2.

import type { GameMachine } from '../game/machine';
import { SimulatedErgAdapter } from './simulated';
import type { ErgAdapter, Slot } from './types';
import { SLOTS } from './types';

export class ErgManager {
  adapters: Record<number, ErgAdapter | null> = { 1: null, 2: null, 3: null, 4: null };
  /** Packets per slot, for the debug overlay. */
  packets: Record<number, { count: number; lastT: number }> = {};

  constructor(private game: GameMachine, private rng: () => number = Math.random) {}

  /** Make the adapters match the slot modes chosen in the lobby. */
  sync() {
    for (const slot of SLOTS) {
      const info = this.game.slotInfo(slot);
      const a = this.adapters[slot];
      const want = info.mode === 'bot' ? `bot:${info.botKind}` : info.mode;
      const have = a instanceof SimulatedErgAdapter ? (a.mode === 'manual' ? 'manual' : `bot:${a.mode}`) : a ? 'pm5' : 'off';
      if (want === have) continue;
      a?.disconnect();
      this.adapters[slot] = null;
      if (info.mode === 'bot' || info.mode === 'manual') {
        const sim = new SimulatedErgAdapter(slot, info.mode === 'manual' ? 'manual' : info.botKind, this.rng);
        this.attach(slot, sim);
        void sim.connect();
      }
    }
  }

  private attach(slot: Slot, a: ErgAdapter) {
    this.adapters[slot] = a;
    this.packets[slot] = { count: 0, lastT: 0 };
    a.onSample((s) => {
      if (this.adapters[slot] !== a) return; // an old adapter we replaced
      this.packets[slot].count++;
      this.packets[slot].lastT = s.t;
      this.game.sample(s);
    });
    a.onStroke((e) => {
      if (this.adapters[slot] !== a) return;
      this.game.stroke(e);
    });
  }

  manual(slot: Slot): SimulatedErgAdapter | null {
    const a = this.adapters[slot];
    return a instanceof SimulatedErgAdapter && a.mode === 'manual' ? a : null;
  }

  /** Advance simulated rowers to nowMs and tell bots what the round is calling. */
  step(nowMs: number) {
    const intent = this.game.intent();
    for (const slot of SLOTS) {
      const a = this.adapters[slot];
      if (a instanceof SimulatedErgAdapter) {
        a.setIntent(intent, nowMs);
        a.step(nowMs);
      }
    }
  }
}
