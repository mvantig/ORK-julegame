// Rowing in sync: everyone's catch lands within a short window, several strokes in a row.
// Each time the last rower of a "shared stroke" catches inside the window, the count goes up and the
// screen pulses. When someone is late (the window closes without everyone) or the room stops, it resets.
import { config } from '../config';
import type { StrokeEvent } from '../erg/types';

export class StrokeSync {
  /** Shared strokes in a row. */
  count = 0;
  /** Time of the last shared stroke (the screen pulses on it). */
  pulseAt = -Infinity;
  /** First catch of the shared stroke that is being collected now. */
  private pendingSince: number | null = null;
  private latest: Record<number, number> = {};

  reset() {
    this.count = 0;
    this.pulseAt = -Infinity;
    this.pendingSince = null;
    this.latest = {};
  }

  /** In sync now: enough shared strokes in a row, and the last one was recent. */
  active(now: number): boolean {
    return this.count >= config.syncStrokes && now - this.pulseAt < config.syncHoldMs;
  }

  /** A catch from one rower. `rowers` are the slots that must all catch together (2 or more). */
  stroke(e: StrokeEvent, rowers: number[]) {
    if (rowers.length < 2 || !rowers.includes(e.slot)) return;
    const t = e.catchT ?? e.t;
    this.latest[e.slot] = t;
    if (this.pendingSince === null || t - this.pendingSince > config.syncWindowMs) this.pendingSince = t;
    const all = rowers.every((s) => (this.latest[s] ?? -Infinity) >= this.pendingSince! && Math.abs(this.latest[s] - t) <= config.syncWindowMs);
    if (all) {
      this.count++;
      this.pulseAt = t;
      this.pendingSince = null;
    }
  }

  /** Called every tick: a shared stroke that did not complete in time breaks the run. */
  tick(now: number) {
    if (this.pendingSince !== null && now - this.pendingSince > config.syncWindowMs + 150) {
      this.count = 0;
      this.pendingSince = null;
    }
    if (now - this.pulseAt > config.syncHoldMs) this.count = 0;
  }
}
