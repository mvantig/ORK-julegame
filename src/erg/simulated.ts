// SimulatedErgAdapter: a pretend rower. Used for bots (slots with nobody on them)
// and for "manual" mode, where the coach drives one slot with keys or sliders.
//
// It does not use timers itself. Something calls step(nowMs) about 10 times a second
// (the game loop in the browser, or a fast loop in tests), and the bot produces the
// strokes that "should" have happened up to that moment. That makes tests deterministic.

import type { ErgAdapter, ErgSample, ErgStatus, Intent, Slot, StrokeEvent } from './types';
import { splitFromWatts } from './physics';

export type BotKind = 'beginner' | 'steady' | 'showoff';
export type SimMode = BotKind | 'manual';

interface Personality {
  cruiseRate: number;          // rate when nothing is being called
  basePowerW: number;          // power at rate 20
  reactionS: [number, number]; // min / max delay before reacting to a new call
  missChance: number;          // chance of not noticing a call for a long while
  overshoot: [number, number]; // extra spm added on top of the call (show-off)
  wobble: number;              // how much the rate wanders around the aim (spm)
  maxChangePerStroke: number;  // how quickly the rower can change rate (spm per stroke)
  driveLengthM: number;        // typical handle travel per drive
  pressureFollow: number;      // 1 = follows pressure calls exactly, 0 = ignores them (always pulls hard)
}

export const PERSONALITIES: Record<BotKind, Personality> = {
  beginner: { cruiseRate: 20, basePowerW: 110, reactionS: [2, 5], missChance: 0.12, overshoot: [0, 0], wobble: 1.2, maxChangePerStroke: 1.5, driveLengthM: 1.28, pressureFollow: 0.8 },
  steady:   { cruiseRate: 20, basePowerW: 170, reactionS: [1, 3], missChance: 0.0,  overshoot: [0, 0], wobble: 0.35, maxChangePerStroke: 2.5, driveLengthM: 1.45, pressureFollow: 1 },
  showoff:  { cruiseRate: 23, basePowerW: 260, reactionS: [0.5, 1.5], missChance: 0.0, overshoot: [1.5, 3.5], wobble: 0.8, maxChangePerStroke: 3.5, driveLengthM: 1.38, pressureFollow: 0.3 },
};

export class SimulatedErgAdapter implements ErgAdapter {
  status: ErgStatus = 'disconnected';
  label: string;

  /** Manual-mode controls (only used when mode === 'manual'). */
  manual = { rate: 20, powerW: 150, easy: false, rowing: true };

  private sampleCbs: ((s: ErgSample) => void)[] = [];
  private strokeCbs: ((e: StrokeEvent) => void)[] = [];
  private p: Personality;

  private started = false;
  private nextStrokeAt = 0;
  private nextSampleAt = 0;
  private startMs = 0;
  private rate = 20;              // the rate the bot is actually rowing now
  private aim = 20;               // the rate the bot is trying to reach
  private drift = 0;              // slow random wander (beginners)
  private pendingAim: { rate: number; at: number } | null = null;
  private easyAt: number | null = null;
  private easyNow = false;
  private pressure = 1;           // share of own normal power the bot is pulling now
  private pendingPressure: { p: number; at: number } | null = null;
  private ratio: number | undefined;
  private pause = false;
  private reach = false;
  private quick = false;
  private beat: Intent['beat'];
  /** Damper setting of this pretend erg, so the lobby's drag factor check has something to show. */
  dragFactor: number;
  private lastIntent: Intent = {};
  private strokeCount = 0;
  private distanceM = 0;
  private recentRates: number[] = [];
  private last: StrokeEvent | null = null;

  constructor(
    public slot: Slot,
    public mode: SimMode,
    private rng: () => number = Math.random,
  ) {
    this.p = PERSONALITIES[mode === 'manual' ? 'steady' : mode];
    this.label = mode === 'manual' ? 'Manual' : `Bot (${mode})`;
    this.rate = this.p.cruiseRate;
    this.aim = this.p.cruiseRate;
    this.dragFactor = Math.round(this.rand(115, 128));
  }

  async connect(): Promise<void> {
    this.status = 'connected';
  }
  disconnect(): void {
    this.status = 'disconnected';
  }
  onSample(cb: (s: ErgSample) => void): void {
    this.sampleCbs.push(cb);
  }
  onStroke(cb: (e: StrokeEvent) => void): void {
    this.strokeCbs.push(cb);
  }

  private rand(a: number, b: number) {
    return a + (b - a) * this.rng();
  }

  /** The round tells bots what is being called. Bots react after a human-like delay. */
  setIntent(intent: Intent, nowMs: number): void {
    if (this.mode === 'manual') return;
    const prev = this.lastIntent;
    this.lastIntent = { ...intent };

    if (intent.targetRate !== prev.targetRate) {
      let delayS = this.rand(...this.p.reactionS);
      if (this.rng() < this.p.missChance) delayS += this.rand(6, 12); // "sorry, didn't hear that"
      const goal = intent.targetRate ?? this.p.cruiseRate;
      const over = intent.targetRate ? this.rand(...this.p.overshoot) : 0;
      this.pendingAim = { rate: goal + over, at: nowMs + delayS * 1000 };
    }
    if (intent.pressure !== prev.pressure) {
      // Show-offs pull hard whatever is called; others follow the call (with the same reaction delay).
      const wanted = intent.pressure ?? 1;
      const p = 1 + (wanted - 1) * this.p.pressureFollow;
      this.pendingPressure = { p: Math.max(p, wanted > 1 ? wanted : p), at: nowMs + this.rand(...this.p.reactionS) * 1000 };
    }
    this.ratio = intent.ratio;
    this.pause = !!intent.pause;
    this.reach = !!intent.reach;
    this.quick = !!intent.quick;
    this.beat = intent.beat;
    if (intent.easy && !prev.easy) this.easyAt = nowMs + this.rand(...this.p.reactionS) * 1000;
    if (!intent.easy) {
      this.easyAt = null;
      this.easyNow = false;
    }
  }

  /** Produce every stroke and sample due up to nowMs. */
  step(nowMs: number): void {
    if (this.status !== 'connected') return;
    if (!this.started) {
      this.started = true;
      this.startMs = nowMs;
      this.nextStrokeAt = nowMs + this.rand(500, 2500);
      this.nextSampleAt = nowMs;
    }
    // Strokes first, in time order, so reaction timing is exact even with a slow loop.
    while (this.nextStrokeAt <= nowMs) {
      const t = this.nextStrokeAt;
      const cycleS = this.emitStroke(t);
      if (cycleS <= 0) {
        this.nextStrokeAt = t + 500; // not rowing: check again shortly
      } else if (this.beat && this.mode !== 'manual') {
        // Rowing on a beat: wait for the next beat (with a human-sized timing error).
        const { firstMs, periodMs } = this.beat;
        const earliest = t + cycleS * 750;
        const k = Math.max(0, Math.ceil((earliest - firstMs) / periodMs));
        this.nextStrokeAt = Math.max(t + 600, firstMs + k * periodMs + this.rand(-1, 1) * this.p.wobble * 330);
      } else {
        this.nextStrokeAt = t + cycleS * 1000;
      }
    }
    while (this.nextSampleAt <= nowMs) {
      this.emitSample(this.nextSampleAt);
      this.nextSampleAt += 500;
    }
  }

  /** Emits one stroke at time t and returns the length of the next cycle in seconds (0 = not rowing). */
  private emitStroke(t: number): number {
    let rate: number;
    let power: number;

    if (this.mode === 'manual') {
      if (!this.manual.rowing) return 0;
      rate = this.manual.rate + this.rand(-0.2, 0.2);
      power = this.manual.easy ? 20 : this.manual.powerW * this.rand(0.97, 1.03);
    } else {
      if (this.pendingAim && t >= this.pendingAim.at) {
        this.aim = this.pendingAim.rate;
        this.pendingAim = null;
      }
      if (this.easyAt !== null && t >= this.easyAt) this.easyNow = true;
      if (this.pendingPressure && t >= this.pendingPressure.at) {
        this.pressure = this.pendingPressure.p;
        this.pendingPressure = null;
      }

      // Beginners drift slowly around their aim; everyone has some stroke-to-stroke noise.
      this.drift = Math.max(-2, Math.min(2, this.drift * 0.85 + this.rand(-1, 1) * this.p.wobble * 0.6));
      const wanted = this.aim + (this.mode === 'beginner' ? this.drift : 0);
      const delta = Math.max(-this.p.maxChangePerStroke, Math.min(this.p.maxChangePerStroke, wanted - this.rate));
      this.rate = Math.max(14, Math.min(40, this.rate + delta));
      rate = this.rate + this.rand(-1, 1) * this.p.wobble * 0.5;
      // A pressure call ("light", "half") is a share of the bot's normal power whatever the rate.
      // Without one, power rises with the rate.
      const rateEffect = this.pressure !== 1 ? 1 : Math.pow(rate / 20, 1.5);
      power = this.p.basePowerW * rateEffect * this.pressure * this.rand(0.95, 1.05);
      if (this.easyNow) {
        power *= 0.15;
        rate = Math.max(14, rate - 4);
      }
    }

    // Harder pulls make the drive a little quicker; a pause or a slow slide makes the recovery longer.
    const driveTimeS = Math.max(0.5, Math.min(1.05,
      1.0 - (rate - 18) * 0.012 - (this.pressure - 1) * 0.08 + this.rand(-0.04, 0.04))) * (this.quick && this.mode !== 'manual' ? 0.82 : 1);
    let recoveryTimeS = Math.max(0.3, 60 / rate - driveTimeS);
    if (this.mode !== 'manual') {
      if (this.ratio && recoveryTimeS < this.ratio * driveTimeS) recoveryTimeS = this.ratio * driveTimeS * this.rand(1.0, 1.1);
      if (this.pause) recoveryTimeS += this.rand(1.6, 2.3);
    }
    const cycleS = driveTimeS + recoveryTimeS;
    const instRate = 60 / cycleS;
    const paceS500 = splitFromWatts(power);
    const strokeDistanceM = (500 / paceS500) * cycleS;
    const driveLengthM = this.p.driveLengthM * (this.easyNow ? 0.85 : 1) * (this.reach && this.mode !== 'manual' ? 1.09 : 1) * this.rand(0.97, 1.03);
    const workJ = power * cycleS;
    const avgForceLbf = workJ / driveLengthM / 4.448; // newtons to pounds-force
    const peakForceLbf = avgForceLbf * this.rand(1.7, 1.9);

    this.strokeCount++;
    this.distanceM += strokeDistanceM;
    this.recentRates.push(instRate);
    if (this.recentRates.length > 3) this.recentRates.shift();

    const e: StrokeEvent = {
      slot: this.slot, t, strokeCount: this.strokeCount,
      driveTimeS, recoveryTimeS, powerW: Math.round(power), paceS500, instRate,
      // Like a real monitor: an average of the last few strokes, so it lags behind.
      monitorRate: Math.round(this.recentRates.reduce((a, b) => a + b, 0) / this.recentRates.length),
      driveLengthM, strokeDistanceM, workJ,
      avgForceLbf: Math.round(avgForceLbf * 10) / 10,
      peakForceLbf: Math.round(peakForceLbf * 10) / 10,
      catchT: t,
    };
    this.last = e;
    for (const cb of this.strokeCbs) cb(e);
    return cycleS;
  }

  private emitSample(t: number): void {
    const rowing = this.last && t - this.last.t < 6000;
    // Mimic the monitor's averaged rate, which lags a few strokes behind.
    const pmRate = rowing && this.recentRates.length
      ? Math.round(this.recentRates.reduce((a, b) => a + b, 0) / this.recentRates.length)
      : 0;
    const s: ErgSample = {
      slot: this.slot, t,
      elapsedS: (t - this.startMs) / 1000,
      distanceM: this.distanceM,
      strokeRate: pmRate,
      instRate: rowing ? this.last!.instRate : undefined,
      paceS500: rowing ? this.last!.paceS500 : undefined,
      strokePowerW: rowing ? this.last!.powerW : undefined,
      strokeCount: this.strokeCount,
      dragFactor: this.dragFactor,
    };
    for (const cb of this.sampleCbs) cb(s);
  }
}
