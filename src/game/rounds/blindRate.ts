// Blind Rate: hit a rate (22, 24 or 26) by feel. The lanes hide every number and colour until the
// result screen, which reveals each rower's average rate. Like rowing in a boat without a monitor.
// Points like Split Sniper: share of strokes on the rate (up to 800) + 50 per 5 in a row (up to 200).

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { isOnTarget, sniperPoints, withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateOf } from './common';

export function createBlindRate(opts: Partial<RoundOptions> & { target?: number } = {}): RoundType {
  const cfg = config.rounds.blindRate;
  let ctx: RoundContext;
  let nowMs = 0;
  let target = opts.target ?? 24;
  const rates: Record<number, number[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  return {
    id: 'blindRate',
    name: t.blindRate.name,
    rule: t.blindRate.rule,
    icon: '🙈',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      if (opts.target === undefined) target = cfg.targets[Math.floor(c.rng() * cfg.targets.length)];
      for (const s of c.slots) rates[s] = [];
      c.emit({ kind: 'voice', text: t.voice.blind(numberWords(target)), interrupt: true });
    },

    onStroke(e) {
      if (!rates[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs + cfg.settleS * 1000 * ctx.timeScale) return;
      rates[e.slot].push(rateOf(e));
    },

    onTick(now) {
      nowMs = now;
    },

    call() {
      return t.blindRate.call(target);
    },

    intent() {
      return { targetRate: target };
    },

    // Nothing to read: no number, no colour, no tuner, no points. Only "rowing" or "idle".
    liveView(slot: Slot): LaneView {
      return {
        status: isFresh(last[slot], nowMs) ? 'off' : 'idle',
        big: { kind: 'text', text: '🙈', sub: t.blindRate.sub },
        points: 0,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const rs = rates[slot];
        const sc = sniperPoints(rs.map((r) => isOnTarget(r, target, ctx.tolerance)), ctx.durationS - cfg.settleS * ctx.timeScale);
        const avg = rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null;
        perSlot[slot] = {
          points: withParticipation(sc.points, rs.length),
          hit: sc.share >= 0.5,
          reactionS: null,
          hitShare: sc.share,
          strokes: rs.length,
          note: avg !== null ? t.blindRate.note(avg, target) : undefined,
        };
      }
      return { roundId: 'blindRate', perSlot };
    },
  };
}
