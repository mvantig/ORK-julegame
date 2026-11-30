// Pressure Ladder: rate stays at 22 while the voice calls "Light!", "Half!" or "Full!", like a cox.
// Four blocks in random order (every level at least once). Each stroke is compared with the rower's
// OWN warm-up power: light = 50%, half = 75% (± 10%, ± 15% on Easy, ± 7.5% on Hard), full = at least 105%.
// A stroke only counts at the called rate (22 ± 2 on Normal); outside it, the tuner steers the rate first.
// Each block is worth a quarter of the round: its share of strokes on target.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { withParticipation } from '../scoring';
import { tunerHint } from '../gauge';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateOf, shuffle, techniqueBand } from './common';

export type PressureLevel = 'light' | 'half' | 'full';
const LEVELS: PressureLevel[] = ['light', 'half', 'full'];

/** Block order: the three levels shuffled, then more blocks, never the same level twice in a row. */
export function pressureOrder(blocks: number, rng: () => number): PressureLevel[] {
  const order = shuffle(LEVELS, rng);
  while (order.length < blocks) {
    const options = LEVELS.filter((l) => l !== order[order.length - 1]);
    order.push(options[Math.floor(rng() * options.length)]);
  }
  return order.slice(0, blocks);
}

/** Tolerance in percent of your own power: Easy 15, Normal 10, Hard 7.5. */
export const pressureTolerancePct = (rateTolerance: number) => 5 + 5 * rateTolerance;

export function createPressureLadder(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.pressureLadder;
  let ctx: RoundContext;
  let nowMs = 0;
  let order: PressureLevel[] = [];
  let called = -1;
  // Per slot, per block: was each stroke on target?
  const on: Record<number, boolean[][]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const blockMs = () => (ctx.durationS * 1000) / cfg.blocks;
  const blockIndex = (tMs: number) => Math.max(0, Math.min(cfg.blocks - 1, Math.floor((tMs - ctx.startMs) / blockMs())));
  const targetPct = (lvl: PressureLevel) => Math.round(cfg.levels[lvl] * 100);
  const pctOf = (slot: Slot, e: StrokeEvent) => Math.round((e.powerW / ctx.baselines[slot].powerW) * 100);
  const gaugeFor = (lvl: PressureLevel, pct: number | undefined): Gauge => ({
    kind: 'pressure', value: pct, target: targetPct(lvl),
    tolerance: lvl === 'full' ? 0 : pressureTolerancePct(ctx.tolerance), closeBand: 10, span: 40,
    atLeast: lvl === 'full', label: `${t.pressureLadder.levels[lvl]} ${targetPct(lvl)}%`,
  });
  const rateOk = (rate: number) => {
    const [lo, hi] = techniqueBand(ctx, cfg.rate);
    return rate >= lo && rate <= hi;
  };
  /** The tuner: the rate when it is outside the band (pressure cannot count then), else the pressure. */
  const laneGauge = (lvl: PressureLevel, rate: number | undefined, pct: number | undefined): Gauge => {
    if (rate === undefined || rateOk(rate)) return gaugeFor(lvl, pct);
    const [lo, hi] = techniqueBand(ctx, cfg.rate);
    return { kind: 'rate', value: rate, target: cfg.rate, tolerance: (hi - lo) / 2, closeBand: 1.5, span: 6, label: `${lo}-${hi}` };
  };
  const blockPoints = (slot: Slot, i: number) => {
    const b = on[slot]?.[i] ?? [];
    return b.length ? Math.round((1000 / cfg.blocks) * (b.filter(Boolean).length / b.length)) : 0;
  };
  const blockHit = (slot: Slot, i: number) => {
    const b = on[slot]?.[i] ?? [];
    return b.length > 0 && b.filter(Boolean).length / b.length >= 0.5;
  };

  return {
    id: 'pressureLadder',
    name: t.pressureLadder.name,
    rule: t.pressureLadder.rule,
    icon: '🎚️',
    durationS: lengthS(cfg.blockS, opts.length ?? 'normal') * cfg.blocks,
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      order = pressureOrder(cfg.blocks, c.rng);
      for (const s of c.slots) on[s] = order.map(() => []);
      called = 0;
      c.emit({ kind: 'voice', text: t.voice.pressure(order[0]), interrupt: true });
    },

    onStroke(e) {
      if (!on[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      const i = blockIndex(e.t);
      // The first few seconds of each block are for changing pressure.
      if (e.t < ctx.startMs + i * blockMs() + cfg.settleS * 1000 * ctx.timeScale) return;
      on[e.slot][i].push(rateOk(rateOf(e)) && tunerHint(gaugeFor(order[i], pctOf(e.slot, e))).cls === 'on');
    },

    onTick(now) {
      nowMs = now;
      const i = blockIndex(now);
      if (i !== called) {
        called = i;
        ctx.emit({ kind: 'voice', text: t.voice.pressure(order[i]), interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'tick' });
      }
    },

    call() {
      const i = ctx ? blockIndex(nowMs) : 0;
      return t.pressureLadder.call(order[i] ?? 'light', cfg.rate);
    },

    intent() {
      const lvl = order[ctx ? blockIndex(nowMs) : 0] ?? 'half';
      return { targetRate: cfg.rate, pressure: lvl === 'full' ? 1.12 : cfg.levels[lvl] };
    },

    liveView(slot: Slot): LaneView {
      const i = blockIndex(nowMs);
      const e = last[slot];
      const fresh = isFresh(e, nowMs);
      const pct = fresh ? pctOf(slot, e) : undefined;
      const rate = fresh ? rateOf(e) : undefined;
      const gauge = laneGauge(order[i], rate, pct);
      // Points: finished blocks in full, the current block growing over its time.
      let points = 0;
      for (let k = 0; k < i; k++) points += blockPoints(slot, k);
      const inBlock = Math.max(0, Math.min(1, (nowMs - ctx.startMs - i * blockMs()) / blockMs()));
      points += Math.round(blockPoints(slot, i) * inBlock);
      const lit = order.filter((_, k) => k <= i && blockHit(slot, k)).length;
      return {
        rate,
        status: pct === undefined ? 'idle' : tunerHint(gauge).cls,
        big: { kind: 'text', text: pct !== undefined ? `${pct}%` : '–', sub: t.pressureLadder.sub },
        badge: lit ? t.pressureLadder.lights(lit) : undefined,
        points,
        gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const strokes = on[slot].reduce((a, b) => a + b.length, 0);
        const good = on[slot].reduce((a, b) => a + b.filter(Boolean).length, 0);
        const pts = order.reduce((a, _, i) => a + blockPoints(slot, i), 0);
        const hits = order.filter((_, i) => blockHit(slot, i)).length;
        perSlot[slot] = {
          points: withParticipation(pts, strokes),
          hit: hits >= Math.ceil(cfg.blocks / 2),
          reactionS: null,
          hitShare: strokes ? good / strokes : 0,
          strokes,
          note: t.pressureLadder.note(hits, cfg.blocks),
        };
      }
      return { roundId: 'pressureLadder', perSlot };
    },
  };
}
