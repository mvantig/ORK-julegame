// Power Ten Pairs (pairs): settle at rate 24, then the cox calls "Power ten!". Your next 10 strokes
// count: each one at 115% or more of your OWN normal power is a strong stroke. A huge countdown of
// your strokes left. Points: 100 per strong stroke (the pair scoring then mixes in your partner's).
// The round ends early when everyone has done their 10.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { tunerHint } from '../gauge';
import { withParticipation } from '../scoring';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateGauge, rateOf } from './common';

export function createPowerTenPairs(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.powerTenPairs;
  const settleS = lengthS(cfg.settleS, opts.length ?? 'normal');
  let ctx: RoundContext;
  let nowMs = 0;
  let calledPush = false;
  const push: Record<number, boolean[]> = {}; // per slot: the counted strokes, strong or not
  const last: Record<number, StrokeEvent | undefined> = {};

  const pushAt = () => ctx.startMs + settleS * 1000 * ctx.timeScale;
  const pctOf = (slot: Slot, e: StrokeEvent) => Math.round((e.powerW / ctx.baselines[slot].powerW) * 100);
  const target = Math.round(cfg.pressure * 100);
  const strong = (slot: Slot) => (push[slot] ?? []).filter(Boolean).length;
  const pressureGauge = (pct: number | undefined): Gauge => ({
    kind: 'pressure', value: pct, target, tolerance: 0, closeBand: 10, span: 40, atLeast: true, label: `${target}%`,
  });

  return {
    id: 'powerTenPairs',
    name: t.powerTenPairs.name,
    rule: t.powerTenPairs.rule,
    icon: '💪',
    durationS: settleS + cfg.pushS,
    mode: 'pairs',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      for (const s of c.slots) push[s] = [];
      c.emit({ kind: 'voice', text: t.voice.powerSettle(numberWords(cfg.rate)), interrupt: true });
    },

    onStroke(e) {
      if (!push[e.slot]) return;
      last[e.slot] = e;
      // Strokes count from the call, until you have done your 10.
      if (e.t < pushAt() || push[e.slot].length >= cfg.strokes) return;
      push[e.slot].push(e.powerW >= ctx.baselines[e.slot].powerW * cfg.pressure);
      if (push[e.slot].length === cfg.strokes && strong(e.slot) >= cfg.strokes - 2) ctx.emit({ kind: 'sfx', name: 'cheer' });
    },

    onTick(now) {
      nowMs = now;
      if (!calledPush && now >= pushAt()) {
        calledPush = true;
        ctx.emit({ kind: 'voice', text: t.voice.powerTen, interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'go' });
      }
    },

    done() {
      return !!ctx && calledPush && ctx.slots.every((s) => push[s].length >= cfg.strokes);
    },

    call() {
      return ctx && nowMs >= pushAt() ? t.powerTenPairs.call : t.powerTenPairs.settle(cfg.rate);
    },

    intent() {
      return ctx && nowMs >= pushAt() ? { targetRate: cfg.rate + 4, pressure: cfg.pressure + 0.07 } : { targetRate: cfg.rate };
    },

    liveView(slot: Slot): LaneView {
      const e = isFresh(last[slot], nowMs) ? last[slot] : undefined;
      const rate = e ? rateOf(e) : undefined;
      if (nowMs < pushAt()) {
        // Settling: the usual rate tuner.
        const g = rateGauge(rate, cfg.rate, ctx.tolerance + 1, ctx.closeBand);
        return { rate, status: rate === undefined ? 'idle' : tunerHint(g).cls, gauge: g, points: 0 };
      }
      const left = cfg.strokes - push[slot].length;
      const g = pressureGauge(e ? pctOf(slot, e) : undefined);
      return {
        rate,
        status: left === 0 ? 'on' : e ? tunerHint(g).cls : 'idle',
        big: { kind: 'text', text: left > 0 ? String(left) : t.powerTenPairs.done, sub: left > 0 ? t.powerTenPairs.left : undefined },
        badge: strong(slot) ? t.powerTenPairs.strong(strong(slot)) : undefined,
        points: Math.round((1000 / cfg.strokes) * strong(slot)),
        gauge: left > 0 ? g : undefined,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const n = strong(slot);
        perSlot[slot] = {
          points: withParticipation(Math.round((1000 / cfg.strokes) * n), push[slot].length),
          hit: n >= Math.ceil(cfg.strokes * 0.7),
          reactionS: null,
          hitShare: n / cfg.strokes,
          strokes: push[slot].length,
          note: t.powerTenPairs.note(n, cfg.strokes),
        };
      }
      return { roundId: 'powerTenPairs', perSlot };
    },
  };
}
