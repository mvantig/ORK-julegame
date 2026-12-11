// Two technique objectives at a fixed easy rate, built on one shared base:
//  - Ratio Master: rate 20 with the recovery at least twice as long as the drive (slow slide).
//  - Sleigh Glide: rate 20, and every stroke travels further than your own normal stroke.
// A stroke counts when it is inside the rate band AND meets the technique target. Points like
// Split Sniper: share of good strokes (up to 800) plus 50 for every 5 in a row (up to 200).
// The tuner shows the rate first when it is outside the band (the technique cannot count then),
// otherwise the technique target. One target at a time, as the design rule asks.

import type { Intent, Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { sniperPoints, withParticipation } from '../scoring';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { tunerHint } from '../gauge';
import { difficultyOf, isFresh, lengthS, rateOf, runAtEnd, strokeDistance, techniqueBand } from './common';

interface TechniqueSpec {
  id: string;
  name: string;
  rule: string;
  icon: string;
  durationS: number;
  rate: number;
  settleS: number;
  /** The technique value of one stroke (ratio, or % of normal distance). */
  value: (ctx: RoundContext, slot: Slot, e: StrokeEvent) => number | undefined;
  /** The value to reach (at least). */
  target: (ctx: RoundContext) => number;
  /** The tuner for the technique value. */
  gauge: (value: number | undefined, target: number) => Gauge;
  /** Big text in the lane for a value, e.g. "1:2.3" or "108%". */
  big: (value: number | undefined) => { text: string; sub?: string };
  call: string;
  voice: string;
  intent: Intent;
  note: (share: number) => string | undefined;
}

function createTechniqueRound(spec: TechniqueSpec): RoundType {
  let ctx: RoundContext;
  const scoringSeconds = () => ctx.durationS - spec.settleS * ctx.timeScale;
  let nowMs = 0;
  const on: Record<number, boolean[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const good = (slot: Slot, e: StrokeEvent) => {
    const r = rateOf(e);
    const [lo, hi] = techniqueBand(ctx, spec.rate);
    const v = spec.value(ctx, slot, e);
    return r >= lo && r <= hi && v !== undefined && v >= spec.target(ctx) - 1e-9;
  };

  return {
    id: spec.id,
    name: spec.name,
    rule: spec.rule,
    icon: spec.icon,
    durationS: spec.durationS,
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      for (const s of c.slots) on[s] = [];
      c.emit({ kind: 'voice', text: spec.voice, interrupt: true });
    },

    onStroke(e) {
      if (!on[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs + spec.settleS * 1000 * ctx.timeScale) return;
      on[e.slot].push(good(e.slot, e));
    },

    onTick(now) {
      nowMs = now;
    },

    call() {
      return spec.call;
    },

    intent() {
      return spec.intent;
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const fresh = isFresh(e, nowMs);
      const rate = fresh ? rateOf(e) : undefined;
      const value = fresh ? spec.value(ctx, slot, e) : undefined;
      const [lo, hi] = techniqueBand(ctx, spec.rate);
      // Rate outside the band: steer the rate first.
      const gauge: Gauge = rate !== undefined && (rate < lo || rate > hi)
        ? { kind: 'rate', value: rate, target: spec.rate, tolerance: (hi - lo) / 2, closeBand: 1.5, span: 6, label: `${lo}-${hi}` }
        : spec.gauge(value, spec.target(ctx));
      const elapsed = Math.min(ctx.durationS, (nowMs - ctx.startMs) / 1000);
      const active = Math.max(0, elapsed - (ctx.durationS - scoringSeconds()));
      const sc = sniperPoints(on[slot] ?? [], active);
      const run = runAtEnd(on[slot] ?? []);
      const big = spec.big(value);
      return {
        rate,
        status: value === undefined ? 'idle' : tunerHint(gauge).cls,
        big: { kind: 'text', text: big.text, sub: big.sub },
        badge: run >= 3 ? t.round.inARow(run) : undefined,
        points: Math.round(sc.points * active / scoringSeconds()),
        gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const sc = sniperPoints(on[slot], scoringSeconds());
        perSlot[slot] = {
          points: withParticipation(sc.points, on[slot].length),
          hit: sc.share >= 0.5,
          reactionS: null,
          hitShare: sc.share,
          strokes: on[slot].length,
          note: on[slot].length ? spec.note(sc.share) : undefined,
        };
      }
      return { roundId: spec.id, perSlot };
    },
  };
}

/** Ratio Master: rate 20, recovery at least twice the drive (1.8 on Easy). */
export function createRatioMaster(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.ratioMaster;
  const target = (ctx: RoundContext) => (difficultyOf(ctx) === 'easy' ? cfg.ratioEasy : cfg.ratio);
  return createTechniqueRound({
    id: 'ratioMaster',
    name: t.ratioMaster.name,
    rule: t.ratioMaster.rule,
    icon: '🦢',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    rate: cfg.rate,
    settleS: cfg.settleS,
    value: (_c, _s, e) => (e.driveTimeS > 0 ? Math.round((e.recoveryTimeS / e.driveTimeS) * 10) / 10 : undefined),
    target,
    gauge: (value, tgt) => ({ kind: 'ratio', value, target: tgt, tolerance: 0, closeBand: 0.3, span: 1.2, atLeast: true, label: `1:${tgt}` }),
    big: (v) => ({ text: v !== undefined ? `1:${v.toFixed(1)}` : '–', sub: t.ratioMaster.sub }),
    call: t.ratioMaster.call(cfg.rate),
    voice: t.voice.ratio(numberWords(cfg.rate)),
    intent: { targetRate: cfg.rate, ratio: cfg.ratio + 0.3 },
    note: (share) => t.round.goodShare(share),
  });
}

/** Sleigh Glide: rate 20, each stroke further than your own normal (5% / 8% / 12% more). */
export function createSleighGlide(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.sleighGlide;
  const target = (ctx: RoundContext) => 100 + cfg.morePct[difficultyOf(ctx)];
  return createTechniqueRound({
    id: 'sleighGlide',
    name: t.sleighGlide.name,
    rule: t.sleighGlide.rule,
    icon: '⛸️',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    rate: cfg.rate,
    settleS: cfg.settleS,
    // Distance per stroke as a percentage of the rower's own warm-up stroke.
    value: (ctx, slot, e) => {
      const d = strokeDistance(e);
      const base = ctx.baselines[slot].strokeDistanceM;
      return d && base > 0 ? Math.round((d / base) * 100) : undefined;
    },
    target,
    gauge: (value, tgt) => ({ kind: 'distance', value, target: tgt, tolerance: 0, closeBand: 5, span: 20, atLeast: true, label: `${tgt}%` }),
    big: (v) => ({ text: v !== undefined ? `${v}%` : '–', sub: t.sleighGlide.sub }),
    call: t.sleighGlide.call(cfg.rate),
    voice: t.voice.glide(numberWords(cfg.rate)),
    intent: { targetRate: cfg.rate, pressure: 1.15 },
    note: (share) => t.round.goodShare(share),
  });
}
