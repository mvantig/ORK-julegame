// Snowball Sleigh (team): rate 24 in four blocks, each a little stronger than the last (100%, 105%,
// 110%, 115% of your OWN normal power). Every stroke on target from anyone grows the crew's one big
// snowball. It reaches Santa's sleigh when the crew has about 60% of its strokes on target.
// Points: up to 800 for your share of strokes on target, +200 for everyone if the snowball arrives.
// (The team scoring then mixes in the crew's average.)

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { tunerHint } from '../gauge';
import { withParticipation } from '../scoring';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateOf, techniqueBand } from './common';

export function createSnowballSleigh(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.snowballSleigh;
  const blocks = cfg.steps.length;
  let ctx: RoundContext;
  let nowMs = 0;
  let called = -1;
  let ball = 0;          // on-target strokes from the whole crew
  let goal = 1;
  let reached = false;
  const on: Record<number, boolean[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const blockMs = () => (ctx.durationS * 1000) / blocks;
  const blockAt = (tMs: number) => Math.max(0, Math.min(blocks - 1, Math.floor((tMs - ctx.startMs) / blockMs())));
  const pctTarget = (i: number) => Math.round(cfg.steps[i] * 100);
  const pctOf = (slot: Slot, e: StrokeEvent) => Math.round((e.powerW / ctx.baselines[slot].powerW) * 100);
  const rateOk = (rate: number) => {
    const [lo, hi] = techniqueBand(ctx, cfg.rate);
    return rate >= lo && rate <= hi;
  };
  /** The tuner: the rate when it is off (nothing counts then), else the pressure for this block. */
  const laneGauge = (slot: Slot, e: StrokeEvent | undefined): Gauge => {
    const rate = e ? rateOf(e) : undefined;
    if (rate === undefined || !rateOk(rate)) {
      const [lo, hi] = techniqueBand(ctx, cfg.rate);
      return { kind: 'rate', value: rate, target: cfg.rate, tolerance: (hi - lo) / 2, closeBand: 1.5, span: 6, label: `${lo}-${hi}` };
    }
    const target = pctTarget(blockAt(nowMs));
    return { kind: 'pressure', value: pctOf(slot, e!), target, tolerance: 0, closeBand: 10, span: 40, atLeast: true, label: `${target}%` };
  };
  const share = (slot: Slot) => {
    const xs = on[slot] ?? [];
    return xs.length ? xs.filter(Boolean).length / xs.length : 0;
  };

  return {
    id: 'snowballSleigh',
    name: t.snowballSleigh.name,
    rule: t.snowballSleigh.rule,
    icon: '☃️',
    durationS: lengthS(cfg.blockS, opts.length ?? 'normal') * blocks,
    mode: 'team',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      // The goal: 60% of the strokes the crew will take at rate 24.
      goal = Math.max(1, Math.round(c.slots.length * ((c.durationS * cfg.rate) / 60) * cfg.goalShare));
      for (const s of c.slots) on[s] = [];
      called = 0;
      c.emit({ kind: 'voice', text: t.voice.snowball(pctTarget(0)), interrupt: true });
    },

    onStroke(e) {
      if (!on[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      const ok = rateOk(rateOf(e)) && e.powerW >= ctx.baselines[e.slot].powerW * cfg.steps[blockAt(e.t)];
      on[e.slot].push(ok);
      if (ok) ball++;
      if (!reached && ball >= goal) {
        reached = true;
        ctx.emit({ kind: 'sfx', name: 'bells' });
        ctx.emit({ kind: 'voice', text: t.voice.snowballReached });
      }
    },

    onTick(now) {
      nowMs = now;
      const i = blockAt(now);
      if (i !== called) {
        called = i;
        ctx.emit({ kind: 'voice', text: t.voice.snowball(pctTarget(i)), interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'tick' });
      }
    },

    call() {
      return t.snowballSleigh.call(pctTarget(ctx ? blockAt(nowMs) : 0));
    },

    intent() {
      const i = ctx ? blockAt(nowMs) : 0;
      return { targetRate: cfg.rate, pressure: cfg.steps[i] + 0.04 };
    },

    visual() {
      return ctx ? { kind: 'snowball', progress: Math.min(1, ball / goal) } : undefined;
    },

    liveView(slot: Slot): LaneView {
      const e = isFresh(last[slot], nowMs) ? last[slot] : undefined;
      const gauge = laneGauge(slot, e);
      return {
        rate: e ? rateOf(e) : undefined,
        status: e ? tunerHint(gauge).cls : 'idle',
        badge: reached ? t.snowballSleigh.reached : undefined,
        points: Math.round(800 * share(slot) * Math.min(1, (nowMs - ctx.startMs) / (ctx.durationS * 1000))) + (reached ? 200 : 0),
        gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const sh = share(slot);
        perSlot[slot] = {
          points: withParticipation(Math.round(800 * sh) + (reached ? 200 : 0), on[slot].length),
          hit: reached && sh >= 0.5,
          reactionS: null,
          hitShare: sh,
          strokes: on[slot].length,
          note: t.snowballSleigh.note(reached, Math.round(sh * 100)),
        };
      }
      return { roundId: 'snowballSleigh', perSlot };
    },
  };
}
