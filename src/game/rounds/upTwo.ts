// Up Two in Two: the most common cox call in a race. After a short settle at rate 20 or 22, the
// voice calls "Up two in two!" or "Down two in two!" every 9 seconds. The new rate must be there
// within 2 strokes of the call ("clean change"), then held until the next call.
// Each change is worth an equal part of 1000: 60% for a clean change, 40% for holding it.
// Sleigh bells ring for the first clean change on each call.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { isOnTarget, rateStatus, withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateGauge, rateOf } from './common';

export interface RateChange {
  atMs: number;   // time of the call
  from: number;
  to: number;
}

/** Plan the calls: the first goes up, then up or down at random, staying within min-max. */
export function planRateChanges(startMs: number, baseMs: number, changeMs: number, endMs: number, startRate: number,
  min: number, max: number, rng: () => number): RateChange[] {
  const out: RateChange[] = [];
  let rate = startRate;
  for (let at = startMs + baseMs; at + changeMs <= endMs + 1; at += changeMs) {
    let dir = out.length === 0 ? 1 : rng() < 0.5 ? 1 : -1;
    if (rate + 2 * dir > max || rate + 2 * dir < min) dir = -dir;
    out.push({ atMs: at, from: rate, to: rate + 2 * dir });
    rate += 2 * dir;
  }
  return out;
}

/** A stroke that ends this soon after the call was already under way: it does not count as one of the two. */
const ALREADY_GOING_MS = 800;

/** Score one change from the strokes between its call and the next call. */
export function scoreChange(strokes: { t: number; rate: number }[], ch: RateChange, tolerance: number) {
  const after = strokes.filter((s) => s.t >= ch.atMs + ALREADY_GOING_MS);
  const firstOn = after.findIndex((s) => isOnTarget(s.rate, ch.to, tolerance));
  const clean = firstOn >= 0 && firstOn < 2;
  // Holding counts from the stroke after you got there (or after the two strokes, if you never did).
  const rest = after.slice(firstOn >= 0 && firstOn < 2 ? firstOn + 1 : 2);
  const hold = rest.length ? rest.filter((s) => isOnTarget(s.rate, ch.to, tolerance)).length / rest.length : 0;
  return { clean, hold, strokes: after.length };
}

export function createUpTwo(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.upTwo;
  let ctx: RoundContext;
  let nowMs = 0;
  let startRate = 20;
  let changes: RateChange[] = [];
  let called = -1;
  const belled = new Set<number>();
  const strokes: Record<number, { t: number; rate: number }[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const endMs = () => ctx.startMs + ctx.durationS * 1000;
  /** Index of the change in force at a time (-1 = still settling). */
  const changeAt = (tMs: number) => {
    let i = -1;
    changes.forEach((c, k) => { if (tMs >= c.atMs) i = k; });
    return i;
  };
  const targetAt = (tMs: number) => {
    const i = changeAt(tMs);
    return i < 0 ? startRate : changes[i].to;
  };
  const strokesFor = (slot: Slot, i: number) => {
    const to = changes[i + 1]?.atMs ?? endMs();
    return (strokes[slot] ?? []).filter((s) => s.t >= changes[i].atMs && s.t < to);
  };
  const changePoints = (slot: Slot, i: number) => {
    const sc = scoreChange(strokesFor(slot, i), changes[i], ctx.tolerance);
    const each = 1000 / Math.max(1, changes.length);
    return { ...sc, points: Math.round(each * (0.6 * (sc.clean ? 1 : 0) + 0.4 * sc.hold)) };
  };

  return {
    id: 'upTwo',
    name: t.upTwo.name,
    rule: t.upTwo.rule,
    icon: '⏫',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      startRate = cfg.startRates[Math.floor(c.rng() * cfg.startRates.length)];
      changes = planRateChanges(c.startMs, cfg.baseS * 1000 * c.timeScale, cfg.changeS * 1000 * c.timeScale, endMs(),
        startRate, cfg.min, cfg.max, c.rng);
      for (const s of c.slots) strokes[s] = [];
      c.emit({ kind: 'voice', text: t.voice.settle(numberWords(startRate)), interrupt: true });
    },

    onStroke(e) {
      if (!strokes[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      strokes[e.slot].push({ t: e.t, rate: rateOf(e) });
      // Sleigh bells for the first clean change on this call.
      const i = changeAt(e.t);
      if (i >= 0 && !belled.has(i) && changePoints(e.slot, i).clean) {
        belled.add(i);
        ctx.emit({ kind: 'sfx', name: 'bells' });
      }
    },

    onTick(now) {
      nowMs = now;
      const i = changeAt(now);
      if (i !== called && i >= 0) {
        called = i;
        const up = changes[i].to > changes[i].from;
        ctx.emit({ kind: 'voice', text: t.voice.twoInTwo(up, numberWords(changes[i].to)), interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'tick' });
      }
    },

    call() {
      if (!ctx) return t.upTwo.settle(startRate);
      const i = changeAt(nowMs);
      return i < 0 ? t.upTwo.settle(startRate) : t.upTwo.call(changes[i].to > changes[i].from, changes[i].to);
    },

    intent() {
      return { targetRate: ctx ? targetAt(nowMs) : startRate };
    },

    liveView(slot: Slot): LaneView {
      const target = targetAt(nowMs);
      const e = last[slot];
      const rate = isFresh(e, nowMs) ? rateOf(e) : undefined;
      const i = changeAt(nowMs);
      let points = 0;
      let cleans = 0;
      for (let k = 0; k < i; k++) {
        const p = changePoints(slot, k);
        points += p.points;
        if (p.clean) cleans++;
      }
      if (i >= 0) {
        const cur = changePoints(slot, i);
        if (cur.clean) {
          cleans++;
          points += Math.round((1000 / changes.length) * 0.6); // the clean part shows at once
        }
      }
      return {
        rate,
        status: rate !== undefined ? rateStatus(rate, target, ctx.tolerance, ctx.closeBand) : 'idle',
        badge: cleans ? t.upTwo.cleans(cleans, Math.max(1, i + 1)) : undefined,
        points,
        gauge: rateGauge(rate, target, ctx.tolerance, ctx.closeBand),
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const scores = changes.map((_, i) => changePoints(slot, i));
        const cleans = scores.filter((s) => s.clean).length;
        const n = strokes[slot].length;
        perSlot[slot] = {
          points: withParticipation(scores.reduce((a, s) => a + s.points, 0), n),
          hit: cleans >= Math.ceil(changes.length / 2),
          reactionS: null,
          hitShare: scores.length ? scores.reduce((a, s) => a + s.hold, 0) / scores.length : 0,
          strokes: n,
          note: t.upTwo.note(cleans, changes.length),
        };
      }
      return { roundId: 'upTwo', perSlot };
    },
  };
}
