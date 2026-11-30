// Pm5Decoder: takes raw PM5 packets (with the time they arrived) and produces the game's
// ErgSample and StrokeEvent. It has no Bluetooth code, so recorded packets can be replayed
// through it in tests exactly as they came from the erg.
//
// A stroke is reported in TWO packets: 0x0035 (drive/recovery time, stroke count) and
// 0x0036 (stroke power, same stroke count). We wait until both have arrived, or 300 ms after
// the first one, and then fire one StrokeEvent.

import { wattsFromSplit, splitFromWatts } from '../physics';
import type { ErgSample, Slot, StrokeEvent } from '../types';
import {
  instRateFrom,
  parseAdditionalStatus1,
  parseAdditionalStrokeData,
  parseGeneralStatus,
  parseStrokeData,
  type AdditionalStrokeData,
  type StrokeData,
} from './parser';

export const STROKE_WAIT_MS = 300;
/**
 * With the PM5's own rate on screen, a stroke also waits for the next status packet (0x0032), which
 * carries the rate the PM5 now shows for this stroke, at most this long.
 */
export const STATUS_WAIT_MS = 600;

/** The short id of the characteristic a packet came from, e.g. '0031'. */
export type PacketKind = '0031' | '0032' | '0033' | '0035' | '0036' | string;

export class Pm5Decoder {
  private sample: ErgSample;
  private pending: { count: number; firstT: number; stroke?: StrokeData; extra?: AdditionalStrokeData; status?: boolean } | null = null;
  /** Wait for a fresh status packet before firing a stroke (set when the game shows the PM5's rate). */
  waitForStatus = false;
  private lastEmittedCount = -1;
  private lastStroke: StrokeEvent | null = null;
  /** Counters for the debug overlay. jitterMs = how uneven the arrival of status packets is. */
  stats = { packets: 0, lastPacketT: 0, strokes: 0, bad: 0, jitterMs: 0 };
  private statusTimes: number[] = [];

  constructor(
    private slot: Slot,
    private onSample: (s: ErgSample) => void,
    private onStroke: (e: StrokeEvent) => void,
  ) {
    this.sample = { slot, t: 0, elapsedS: 0, distanceM: 0, strokeRate: 0 };
  }

  /** Feed one packet. t = performance.now() when it arrived. */
  handle(kind: PacketKind, dv: DataView, t: number) {
    this.stats.packets++;
    this.stats.lastPacketT = t;
    this.flush(t);

    switch (kind) {
      case '0031': {
        const g = parseGeneralStatus(dv);
        if (!g) return void this.stats.bad++;
        Object.assign(this.sample, {
          t, elapsedS: g.elapsedS, distanceM: g.distanceM, strokeState: g.strokeState,
          dragFactor: g.dragFactor || undefined,
        });
        this.noteStatusTiming(t);
        this.onSample({ ...this.sample });
        return;
      }
      case '0032': {
        const a = parseAdditionalStatus1(dv);
        if (!a) return void this.stats.bad++;
        Object.assign(this.sample, {
          t, elapsedS: a.elapsedS, strokeRate: a.strokeRate, paceS500: a.paceS500, heartRate: a.heartRate,
        });
        this.onSample({ ...this.sample });
        if (this.pending) {
          this.pending.status = true;
          if (this.ready(this.pending)) this.emitPending();
        }
        return;
      }
      case '0035': {
        const s = parseStrokeData(dv);
        if (!s) return void this.stats.bad++;
        this.addStrokePart(s.strokeCount, t, { stroke: s });
        return;
      }
      case '0036': {
        const x = parseAdditionalStrokeData(dv);
        if (!x) return void this.stats.bad++;
        if (x.strokePowerW !== undefined) this.sample.strokePowerW = x.strokePowerW;
        this.addStrokePart(x.strokeCount, t, { extra: x });
        return;
      }
      default:
        return; // 0x0033 and others: not needed yet
    }
  }

  /**
   * Timing check for rowing in sync later: the PM5 sends status packets at a fixed interval, so any
   * spread in their arrival times is delay added by Bluetooth. We keep the standard deviation of the
   * gaps between the last 20 status packets.
   */
  private noteStatusTiming(t: number) {
    const ts = this.statusTimes;
    ts.push(t);
    if (ts.length > 21) ts.shift();
    if (ts.length < 5) return;
    const gaps = ts.slice(1).map((x, i) => x - ts[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    this.stats.jitterMs = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  }

  /** Call regularly (the game loop does, ~10 Hz) so a stroke missing its second packet still fires. */
  tick(t: number) {
    this.flush(t);
  }

  private addStrokePart(count: number, t: number, part: { stroke?: StrokeData; extra?: AdditionalStrokeData }) {
    // The PM5 restarts its stroke count when a new piece starts: accept counts going down.
    if (count < this.lastEmittedCount) this.lastEmittedCount = -1;
    if (count === this.lastEmittedCount) return; // the other half of a stroke we already fired
    if (this.pending && this.pending.count !== count) this.emitPending();
    if (!this.pending) this.pending = { count, firstT: t };
    Object.assign(this.pending, part);
    if (this.ready(this.pending)) this.emitPending();
  }

  private ready(p: NonNullable<Pm5Decoder['pending']>) {
    return !!(p.stroke && p.extra && (!this.waitForStatus || p.status));
  }

  private flush(t: number) {
    if (this.pending && t - this.pending.firstT >= (this.waitForStatus ? STATUS_WAIT_MS : STROKE_WAIT_MS)) this.emitPending();
  }

  private emitPending() {
    const p = this.pending;
    this.pending = null;
    if (!p) return;
    this.lastEmittedCount = p.count;
    const s = p.stroke;
    // Without 0x0035 we have no drive/recovery times: fall back to the PM5's averaged rate.
    const instRate = s ? instRateFrom(s.driveTimeS, s.recoveryTimeS) : undefined;
    const rate = instRate ?? (this.sample.strokeRate || undefined);
    if (rate === undefined) return; // nothing useful to report
    let powerW = p.extra?.strokePowerW;
    let pace = this.sample.paceS500;
    if (powerW === undefined && pace) powerW = Math.round(wattsFromSplit(pace));
    if (!pace && powerW) pace = splitFromWatts(powerW);
    const e: StrokeEvent = {
      slot: this.slot,
      t: p.firstT,
      strokeCount: p.count,
      driveTimeS: s?.driveTimeS ?? 0,
      recoveryTimeS: s?.recoveryTimeS ?? 0,
      powerW: powerW ?? 0,
      paceS500: pace ?? 0,
      instRate: rate,
      monitorRate: this.sample.strokeRate || undefined,
      driveLengthM: s?.driveLengthM || undefined,
      strokeDistanceM: s?.strokeDistanceM || undefined,
      peakForceLbf: s?.peakDriveForceLbf || undefined,
      avgForceLbf: s?.avgDriveForceLbf || undefined,
      workJ: s?.workPerStrokeJ || undefined,
      // The stroke packet arrives at the end of the drive, so the catch was one drive time earlier.
      catchT: p.firstT - (s?.driveTimeS ?? 0) * 1000,
    };
    this.stats.strokes++;
    this.lastStroke = e;
    this.sample.instRate = rate;
    this.sample.strokeCount = p.count;
    this.onStroke(e);
  }

  get last(): StrokeEvent | null {
    return this.lastStroke;
  }
}
