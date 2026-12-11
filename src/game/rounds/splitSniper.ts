// Round type 3: Split Sniper.
// Each player's target is their OWN warm-up split. Points for each stroke within ±1 s/500 m
// (±2 s on Easy, ±0.5 s on Hard), plus a bonus for every 5 in a row ("sniper streak").
// Scoring and the lane both use each stroke's split (the PM5's split when that stroke is reported), so the
// bar, the colour and the points always agree (see Live.tsx).

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { sniperPoints, withParticipation } from '../scoring';
import type { LaneStatus } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS } from './common';

export function createSplitSniper(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.splitSniper;
  let ctx: RoundContext;
  const scoringSeconds = () => ctx.durationS - cfg.settleS * ctx.timeScale;
  let nowMs = 0;
  const on: Record<number, boolean[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};
  const target = (slot: Slot) => Math.round(ctx.baselines[slot].splitS500 * 10) / 10;
  // The spm tolerance doubles as seconds: Easy ±2 s, Normal ±1 s, Hard ±0.5 s.
  const tol = () => ctx.tolerance;
  const statusOf = (pace: number | undefined, slot: Slot): LaneStatus => {
    if (!pace) return 'idle';
    const d = Math.abs(pace - target(slot));
    return d <= tol() + 1e-9 ? 'on' : d <= tol() + cfg.closeBandS ? 'close' : 'off';
  };

  return {
    id: 'splitSniper',
    name: t.splitSniper.name,
    rule: t.splitSniper.rule,
    icon: '⏱️',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      for (const s of c.slots) on[s] = [];
      c.emit({ kind: 'voice', text: t.voice.sniper, interrupt: true });
    },

    onStroke(e) {
      if (!on[e.slot]) return;
      last[e.slot] = e;
      // Give everyone a few seconds to settle onto their split before strokes count.
      if (e.t < ctx.startMs + cfg.settleS * 1000 * ctx.timeScale || !e.paceS500) return;
      on[e.slot].push(Math.abs(e.paceS500 - target(e.slot)) <= tol() + 1e-9);
    },

    onTick(now) {
      nowMs = now;
    },

    call() {
      return t.splitSniper.call;
    },

    intent() {
      return { targetRate: 20 }; // bots row their normal warm-up stroke, which gives their own split
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const pace = isFresh(e, nowMs) ? e.paceS500 : undefined;
      const elapsed = Math.min(ctx.durationS, (nowMs - ctx.startMs) / 1000);
      const active = Math.max(0, elapsed - (ctx.durationS - scoringSeconds()));
      const sc = sniperPoints(on[slot] ?? [], active);
      // Points grow over the round in proportion to time, and equal the final score at the end.
      const progress = active / scoringSeconds();
      let run = 0;
      for (const x of on[slot] ?? []) run = x ? run + 1 : 0;
      return {
        paceS500: pace,
        status: statusOf(pace, slot),
        big: { kind: 'split', value: pace },
        badge: run >= 3 ? t.splitSniper.streak(run) : undefined,
        points: Math.round(sc.points * progress),
        gauge: { kind: 'split', value: pace, target: target(slot), tolerance: tol(), closeBand: cfg.closeBandS, span: 6 },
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
          note: sc.streaks ? t.splitSniper.streaks(sc.streaks) : undefined,
        };
      }
      return { roundId: 'splitSniper', perSlot };
    },
  };
}
