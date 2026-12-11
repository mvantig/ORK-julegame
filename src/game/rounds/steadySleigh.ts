// Steady Sleigh (versus): row any pace you like, but make every stroke the same split.
// After a 10 s settle, each rower's spread (standard deviation of their stroke splits, as a share of
// their own average split) is compared. The steadiest wins. No raw power is compared, so anyone can win.
// Points: up to 700 for steadiness (0 at a 4% spread) + 300 / 200 / 100 / 0 for the places.
// The tuner shows your split against your own running average: stay in the green.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { stdDev, withParticipation } from '../scoring';
import { tunerHint } from '../gauge';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, progressOf } from './common';

/** Spread as a share of the average split (0.01 = 1%). null with fewer than 3 strokes. */
export function spreadShare(splits: number[]): number | null {
  if (splits.length < 3) return null;
  const mean = splits.reduce((a, b) => a + b, 0) / splits.length;
  return stdDev(splits) / mean;
}

/** Places by spread, steadiest first. Rowers without a spread get no place. */
export function steadyPlaces(spreads: Record<number, number | null>): Record<number, number | null> {
  const ranked = Object.entries(spreads)
    .filter(([, v]) => v !== null)
    .sort((a, b) => (a[1] as number) - (b[1] as number) || Number(a[0]) - Number(b[0]));
  const out: Record<number, number | null> = {};
  for (const k of Object.keys(spreads)) out[Number(k)] = null;
  ranked.forEach(([slot]) => { out[Number(slot)] = ranked.findIndex(([,v]) => v === spreads[Number(slot)]) + 1; });
  return out;
}

export function createSteadySleigh(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.steadySleigh;
  let ctx: RoundContext;
  let nowMs = 0;
  const splits: Record<number, number[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const steadyPts = (share: number | null) => (share === null ? 0 : Math.round(cfg.steadyMax * Math.max(0, 1 - share / cfg.zeroAtShare)));
  const coverage = (slot: Slot) => Math.min(1, 4 * splits[slot].length / (ctx.durationS - cfg.settleS * ctx.timeScale));
  const places = (final = false) => steadyPlaces(Object.fromEntries(ctx.slots.map((s) =>
    [s, final && coverage(s) < 0.75 ? null : spreadShare(splits[s])])));
  const mean = (slot: Slot) => {
    const xs = splits[slot] ?? [];
    return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : undefined;
  };

  return {
    id: 'steadySleigh',
    name: t.steadySleigh.name,
    rule: t.steadySleigh.rule,
    icon: '⚖️',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'versus',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      for (const s of c.slots) splits[s] = [];
      c.emit({ kind: 'voice', text: t.voice.steady, interrupt: true });
    },

    onStroke(e) {
      if (!splits[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs + cfg.settleS * 1000 * ctx.timeScale || !e.paceS500) return;
      splits[e.slot].push(e.paceS500);
    },

    onTick(now) {
      nowMs = now;
    },

    call() {
      return t.steadySleigh.call;
    },

    intent() {
      return { targetRate: 22 };
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const pace = isFresh(e, nowMs) ? e.paceS500 : undefined;
      const avg = mean(slot);
      const gauge: Gauge | undefined = avg !== undefined
        ? { kind: 'split', value: pace, target: avg, tolerance: ctx.tolerance, closeBand: 1.5, span: 6 }
        : undefined;
      const share = spreadShare(splits[slot] ?? []);
      const place = places()[slot];
      return {
        paceS500: pace,
        status: pace === undefined ? 'idle' : gauge ? tunerHint(gauge).cls : 'close',
        big: { kind: 'split', value: pace },
        badge: place !== null && share !== null ? t.steadySleigh.place(place) : undefined,
        points: Math.round(steadyPts(share) * Math.min(coverage(slot), progressOf(ctx, nowMs))),
        gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      const pl = places(true);
      for (const slot of ctx.slots) {
        const share = spreadShare(splits[slot]);
        const place = pl[slot];
        const placePts = place !== null ? cfg.placePoints[place - 1] ?? 0 : 0;
        const avg = mean(slot);
        perSlot[slot] = {
          points: withParticipation(Math.round(steadyPts(share) * coverage(slot)) + placePts, splits[slot].length),
          hit: place !== null && (place === 1 || (share !== null && share <= cfg.zeroAtShare / 2)),
          reactionS: null,
          hitShare: share === null ? 0 : Math.max(0, 1 - share / cfg.zeroAtShare),
          strokes: splits[slot].length,
          note: share !== null && avg !== undefined ? t.steadySleigh.note(place, share * avg) : undefined,
        };
      }
      return { roundId: 'steadySleigh', perSlot };
    },
  };
}
