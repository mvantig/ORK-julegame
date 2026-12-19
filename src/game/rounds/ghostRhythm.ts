// Round type 5: Ghost Rhythm.
// A ghost reindeer rows on screen at a rate that changes without warning every 10-15 s (18-26).
// The ghost's rate is shown big in the call ("GHOST RATE 22") and said out loud at every change,
// and the ghost pulses on screen at that rate, so everyone knows the common rate. Points = share of strokes within the tolerance of the
// ghost's current rate (up to 1000), ignoring the first 5 s after each change (grace period; 19 Dec 2026 club test: people needed a median 5-6 s to get on the new rate).
// The team version (Ghost Crew) is the same round scored for the whole crew together.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { isOnTarget, rateStatus, withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateGauge, rateOf } from './common';

interface GhostStep {
  atS: number;  // seconds after GO
  rate: number;
}

/** The ghost's timetable: a new rate every 10-15 s, at least 2 spm away from the last one. */
export function ghostPlan(durationS: number, rng: () => number): GhostStep[] {
  const cfg = config.rounds.ghostRhythm;
  const out: GhostStep[] = [];
  let at = 0;
  let rate = 20;
  while (at < durationS) {
    out.push({ atS: at, rate });
    at += cfg.changeS[0] + rng() * (cfg.changeS[1] - cfg.changeS[0]);
    let next = rate;
    while (Math.abs(next - rate) < 2) next = cfg.rates[0] + Math.round(rng() * (cfg.rates[1] - cfg.rates[0]));
    rate = next;
  }
  return out;
}

export function createGhostRhythm(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.ghostRhythm;
  const durationS = lengthS(cfg.durationS, opts.length ?? 'normal');
  let ctx: RoundContext;
  let nowMs = 0;
  let plan: GhostStep[] = [];
  // Where the ghost is in its stroke (0 = catch). It moves on smoothly at the current rate, so when
  // the rate changes the ghost speeds up or slows down instead of jumping back to the catch.
  let phase = 0;
  let lastTick = 0;
  let lastStep = 0;
  const last: Record<number, StrokeEvent | undefined> = {};
  const scored: Record<number, boolean[]> = {};
  const all: Record<number, number> = {};

  const at = (s: number) => ctx.startMs + s * 1000 * ctx.timeScale;
  const stepAt = (now: number) => {
    let i = 0;
    while (i + 1 < plan.length && now >= at(plan[i + 1].atS)) i++;
    return i;
  };
  const share = (slot: Slot) => {
    const xs = scored[slot] ?? [];
    return xs.length ? xs.filter(Boolean).length / xs.length : 0;
  };

  return {
    id: 'ghostRhythm',
    name: t.ghostRhythm.name,
    rule: t.ghostRhythm.rule,
    icon: '👻',
    durationS,
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      plan = ghostPlan(durationS, c.rng);
      phase = 0;
      lastTick = c.startMs;
      lastStep = 0;
      for (const s of c.slots) {
        scored[s] = [];
        all[s] = 0;
      }
      c.emit({ kind: 'voice', text: t.voice.ghostRate(plan[0].rate), interrupt: true });
    },

    onStroke(e) {
      if (!scored[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      all[e.slot]++;
      const i = stepAt(e.t);
      // Grace period after each change: those strokes do not count either way.
      if (e.t < at(plan[i].atS) + cfg.graceS * 1000 * ctx.timeScale) return;
      scored[e.slot].push(isOnTarget(rateOf(e), plan[i].rate, ctx.tolerance));
    },

    onTick(now) {
      const dt = Math.max(0, now - lastTick);
      phase = (phase + dt / (60000 / plan[stepAt(now)].rate)) % 1;
      lastTick = now;
      nowMs = now;
      // A new ghost rate: say it, so nobody has to read it mid-stroke.
      const i = stepAt(now);
      if (i !== lastStep) {
        lastStep = i;
        ctx.emit({ kind: 'voice', text: t.voice.ghostChange(plan[i].rate), interrupt: true });
      }
    },

    call() {
      return t.ghostRhythm.call(ctx ? plan[stepAt(nowMs)].rate : 20);
    },

    intent() {
      return { targetRate: ctx ? plan[stepAt(nowMs)].rate : 20 };
    },

    visual() {
      if (!ctx) return undefined;
      // The ghost "rows" at its rate: phase 0 is the catch, so the light pulses once per stroke.
      return { kind: 'ghost', phase };
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const rate = isFresh(e, nowMs) ? rateOf(e) : undefined;
      const target = plan[stepAt(nowMs)].rate;
      const progress = Math.min(1, (nowMs - ctx.startMs) / (ctx.durationS * 1000));
      return {
        rate,
        status: rate !== undefined ? rateStatus(rate, target, ctx.tolerance, ctx.closeBand) : 'idle',
        points: Math.round(cfg.maxPoints * share(slot) * progress),
        // The tuner shows the ghost's rate as the target, like Hit the Rate.
        gauge: rateGauge(rate, target, ctx.tolerance, ctx.closeBand),
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const sh = share(slot);
        perSlot[slot] = {
          points: withParticipation(Math.round(cfg.maxPoints * sh), all[slot]),
          hit: sh >= 0.5,
          reactionS: null,
          hitShare: sh,
          strokes: all[slot],
        };
      }
      return { roundId: 'ghostRhythm', perSlot };
    },
  };
}
