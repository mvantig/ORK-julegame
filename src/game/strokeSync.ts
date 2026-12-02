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
  /** Arrival time of the first catch since the last shared stroke: the deadline counts from here. */
  private pendingArrival: number | null = null;
  /** Latest catch of the last shared stroke: the next one must be newer than this for everyone. */
  private lastGroupCatch = -Infinity;
  private latest: Record<number, number> = {};

  reset() {
    this.count = 0;
    this.pulseAt = -Infinity;
    this.pendingArrival = null;
    this.lastGroupCatch = -Infinity;
    this.latest = {};
  }

  /** In sync now: enough shared strokes in a row, and the last one was recent. */
  active(now: number): boolean {
    return this.count >= config.syncStrokes && now - this.pulseAt < config.syncHoldMs;
  }

  /**
   * A catch from one rower. `rowers` are the slots that must all catch together (2 or more).
   * A PM5 reports a stroke after the drive, so catch times are in the past and can arrive in any
   * order: the group is judged on its earliest and latest catch, and the deadline on arrival time.
   */
  stroke(e: StrokeEvent, rowers: number[]) {
    if (rowers.length < 2 || !rowers.includes(e.slot)) return;
    const c = e.catchT ?? e.t;
    this.latest[e.slot] = c;
    this.pendingArrival ??= e.t;
    const catches = rowers.map((s) => this.latest[s] ?? -Infinity);
    const lo = Math.min(...catches);
    const hi = Math.max(...catches);
    if (lo > this.lastGroupCatch + config.syncWindowMs && hi - lo <= config.syncWindowMs) {
      this.count++;
      this.pulseAt = e.t;
      this.lastGroupCatch = hi;
      this.pendingArrival = null;
    }
  }

  /** Called every tick: a shared stroke that is not complete well after its first catch arrived breaks the run. */
  tick(now: number) {
    if (this.pendingArrival !== null && now - this.pendingArrival > config.syncWindowMs + config.syncDeliveryMs) {
      this.count = 0;
      this.pendingArrival = null;
    }
    if (now - this.pulseAt > config.syncHoldMs) this.count = 0;
  }
}
