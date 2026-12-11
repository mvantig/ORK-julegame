// Round type 1: Hit the Rate.
// A random even target rate (18-28) is called at GO. Points = reaction (up to 500, falling to 0
// at 15 s) + hold (share of strokes on target for the rest of the round, up to 500).

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { livePoints, rateStatus, scoreRateStretch, withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateGauge, rateOf } from './common';

interface SlotState {
  strokes: { t: number; rate: number }[];
  last?: StrokeEvent;
}

export function createHitTheRate(opts: Partial<RoundOptions> & { target?: number } = {}): RoundType {
  const cfg = config.rounds.hitTheRate;
  let ctx: RoundContext;
  let target = opts.target ?? 22;
  const state: Record<number, SlotState> = {};
  let nowMs = 0;

  return {
    id: 'hitTheRate',
    name: t.hitTheRate.name,
    rule: t.hitTheRate.rule,
    icon: '🎯',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      if (opts.target === undefined) target = cfg.targets[Math.floor(c.rng() * cfg.targets.length)];
      for (const s of c.slots) state[s] = { strokes: [] };
      c.emit({ kind: 'voice', text: t.voice.rateGo(numberWords(target)), interrupt: true });
    },

    onStroke(e) {
      const s = state[e.slot];
      if (!s) return;
      s.last = e; // shown on screen straight away
      // Strokes from before GO (the countdown) are not scored.
      if (e.t < ctx.startMs) return;
      s.strokes.push({ t: e.t, rate: rateOf(e) });
    },

    onTick(now) {
      nowMs = now;
    },

    call() {
      return t.hitTheRate.call(target);
    },

    intent() {
      return { targetRate: target };
    },

    liveView(slot: Slot): LaneView {
      const s = state[slot];
      const last = s?.last;
      const fresh = isFresh(last, nowMs);
      const rate = fresh ? rateOf(last) : undefined;
      const score = s ? scoreRateStretch(s.strokes, ctx.startMs, target, ctx.tolerance, cfg.reactionZeroS, 1, Math.min(nowMs, ctx.startMs + ctx.durationS * 1000)) : null;
      return {
        rate,
        status: rate !== undefined ? rateStatus(rate, target, ctx.tolerance, ctx.closeBand) : 'idle',
        badge: score && score.reactionS !== null ? t.round.hitIn(score.reactionS) : undefined,
        points: score ? livePoints(score, nowMs, ctx.startMs + ctx.durationS * 1000, cfg.reactionZeroS) : 0,
        gauge: rateGauge(rate, target, ctx.tolerance, ctx.closeBand),
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const s = state[slot];
        const sc = scoreRateStretch(s.strokes, ctx.startMs, target, ctx.tolerance, cfg.reactionZeroS, 1, ctx.startMs + ctx.durationS * 1000);
        perSlot[slot] = {
          points: withParticipation(sc.points, sc.strokes),
          hit: sc.hit,
          reactionS: sc.reactionS,
          hitShare: sc.holdShare,
          strokes: sc.strokes,
        };
      }
      return { roundId: 'hitTheRate', perSlot };
    },
  };
}
