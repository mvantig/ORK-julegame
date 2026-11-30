// King of the Hill (versus): a crown sits on the lane closest to the called rate right now.
// The call changes every 10-15 s, so the crown moves often. Ties keep the crown where it is.
// You only get the crown when you are near the call (within the tolerance plus the amber band).
// Points: up to 700 for crown time (a fair share of the time, 1/players, gives 470; 1.5x a fair
// share or more gives the full 700) + up to 300 for your share of strokes on target.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { isOnTarget, rateStatus, withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateGauge, rateOf } from './common';

/** Who wears the crown: the closest rate to the target (near enough), ties keep the current king. */
export function crownHolder(rates: { slot: Slot; rate: number }[], target: number, maxDistance: number, current: Slot | null): Slot | null {
  const near = rates.map((r) => ({ ...r, d: Math.abs(r.rate - target) })).filter((r) => r.d <= maxDistance + 1e-9);
  if (!near.length) return null;
  const best = Math.min(...near.map((r) => r.d));
  const tied = near.filter((r) => r.d === best).map((r) => r.slot);
  if (current !== null && tied.includes(current)) return current;
  return tied[0];
}

export function createKingOfTheHill(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.kingOfTheHill;
  let ctx: RoundContext;
  let nowMs = 0;
  let lastTick = 0;
  let changes: { atMs: number; rate: number }[] = [];
  let called = -1;
  let king: Slot | null = null;
  let lastPop = 0;
  const crownMs: Record<number, number> = {};
  const on: Record<number, boolean[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const callAt = (tMs: number) => {
    let i = 0;
    changes.forEach((c, k) => { if (tMs >= c.atMs) i = k; });
    return i;
  };
  const targetAt = (tMs: number) => changes[callAt(tMs)]?.rate ?? cfg.rates[2];
  const totalMs = () => ctx.durationS * 1000;
  const pointsFor = (slot: Slot) => {
    const fair = totalMs() / Math.max(1, ctx.slots.length);
    const crown = Math.min(1, (crownMs[slot] ?? 0) / (fair * 1.5));
    const xs = on[slot] ?? [];
    const share = xs.length ? xs.filter(Boolean).length / xs.length : 0;
    return Math.round(700 * crown + 300 * share);
  };

  return {
    id: 'kingOfTheHill',
    name: t.kingOfTheHill.name,
    rule: t.kingOfTheHill.rule,
    icon: '👑',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'versus',

    start(c) {
      ctx = c;
      nowMs = lastTick = c.startMs;
      changes = [];
      const end = c.startMs + c.durationS * 1000;
      for (let at = c.startMs; at < end - 3000 * c.timeScale; ) {
        const options = cfg.rates.filter((r) => r !== changes[changes.length - 1]?.rate);
        changes.push({ atMs: at, rate: options[Math.floor(c.rng() * options.length)] });
        at += (cfg.changeS[0] + c.rng() * (cfg.changeS[1] - cfg.changeS[0])) * 1000 * c.timeScale;
      }
      for (const s of c.slots) {
        on[s] = [];
        crownMs[s] = 0;
      }
      called = 0;
      c.emit({ kind: 'voice', text: t.voice.king(numberWords(changes[0].rate)), interrupt: true });
    },

    onStroke(e) {
      if (!on[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      on[e.slot].push(isOnTarget(rateOf(e), targetAt(e.t), ctx.tolerance));
    },

    onTick(now) {
      // The king keeps the crown for the time since the last tick, then we look again.
      if (king !== null && now > lastTick) crownMs[king] += now - lastTick;
      lastTick = now;
      nowMs = now;
      const i = callAt(now);
      if (i !== called) {
        called = i;
        ctx.emit({ kind: 'voice', text: t.voice.king(numberWords(changes[i].rate)), interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'tick' });
      }
      const rates = ctx.slots
        .filter((s) => isFresh(last[s], now) && last[s]!.t >= ctx.startMs)
        .map((s) => ({ slot: s, rate: rateOf(last[s]!) }));
      const next = crownHolder(rates, targetAt(now), ctx.tolerance + ctx.closeBand, king);
      if (next !== king && next !== null && now - lastPop > 1500) {
        lastPop = now;
        ctx.emit({ kind: 'sfx', name: 'pop' });
      }
      king = next;
    },

    call() {
      return t.kingOfTheHill.call(ctx ? targetAt(nowMs) : cfg.rates[2]);
    },

    intent() {
      return { targetRate: ctx ? targetAt(nowMs) : cfg.rates[2] };
    },

    liveView(slot: Slot): LaneView {
      const target = targetAt(nowMs);
      const e = last[slot];
      const rate = isFresh(e, nowMs) ? rateOf(e) : undefined;
      return {
        rate,
        status: rate !== undefined ? rateStatus(rate, target, ctx.tolerance, ctx.closeBand) : 'idle',
        badge: king === slot ? t.kingOfTheHill.king : undefined,
        points: pointsFor(slot), // grows with crown time and strokes
        gauge: rateGauge(rate, target, ctx.tolerance, ctx.closeBand),
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      const most = Math.max(...ctx.slots.map((s) => crownMs[s]));
      for (const slot of ctx.slots) {
        const xs = on[slot];
        perSlot[slot] = {
          points: withParticipation(pointsFor(slot), xs.length),
          hit: most > 0 && crownMs[slot] === most,
          reactionS: null,
          hitShare: xs.length ? xs.filter(Boolean).length / xs.length : 0,
          strokes: xs.length,
          note: t.kingOfTheHill.note(Math.round(crownMs[slot] / 1000)),
        };
      }
      return { roundId: 'kingOfTheHill', perSlot };
    },
  };
}
