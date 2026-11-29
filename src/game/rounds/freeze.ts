// Round type 4: Freeze! (versus)
// Row at a called rate; at a random moment the voice shouts "EASY!". The first player whose stroke
// power drops below 30 W (or 35% of their own power, whichever is higher), or who stops rowing,
// wins most points: 1st 1000, 2nd 800, 3rd 600, 4th 400 (shared over 2-3 freezes in one round).
// Going easy BEFORE the call does not count: "Too early, elf!" and a small penalty.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { FREEZE_EARLY_PENALTY, freezePlacePoints, freezeThresholdW, rateStatus, withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, rateGauge, rateOf } from './common';

interface Freeze {
  rate: number;
  rowFromS: number;   // seconds after GO
  callAtS: number;    // when "EASY!" is shouted
  endS: number;
}

/** Build the timetable of 2-3 freezes. Total length is known up front so the time bar is right. */
export function freezePlan(count: number, rng: () => number): Freeze[] {
  const cfg = config.rounds.freeze;
  const out: Freeze[] = [];
  let t0 = 0;
  for (let i = 0; i < count; i++) {
    const row = cfg.rowS[0] + rng() * (cfg.rowS[1] - cfg.rowS[0]);
    const rate = cfg.rates[Math.floor(rng() * cfg.rates.length)];
    out.push({ rate, rowFromS: t0, callAtS: t0 + row, endS: t0 + row + cfg.easyS });
    t0 += row + cfg.easyS;
  }
  return out;
}

interface SlotFreeze {
  reactionS: number | null;
  early: boolean;
}

export function createFreeze(opts: Partial<RoundOptions> & { plan?: Freeze[] } = {}): RoundType {
  const cfg = config.rounds.freeze;
  const count = cfg.count[opts.length ?? 'normal'];
  // The timetable is drawn in start() with the game's random numbers; this one only sets the length.
  let plan = opts.plan ?? freezePlan(count, () => 0.5);
  const durationS = plan[plan.length - 1].endS;
  let ctx: RoundContext;
  let nowMs = 0;
  let current = -1;    // index of the freeze we are in
  let called = false;  // has "EASY!" been shouted for the current freeze?
  const last: Record<number, StrokeEvent | undefined> = {};
  const strokes: Record<number, StrokeEvent[]> = {};
  const res: Record<number, SlotFreeze[]> = {};

  const at = (s: number) => ctx.startMs + s * 1000 * ctx.timeScale;
  const idx = (now: number) => {
    for (let i = 0; i < plan.length; i++) if (now < at(plan[i].endS)) return i;
    return plan.length - 1;
  };
  const isEasy = (slot: Slot, e: StrokeEvent) => e.powerW < freezeThresholdW(ctx.baselines[slot].powerW);

  /** Work out who froze when, for one freeze. */
  const judge = (i: number, slot: Slot): SlotFreeze => {
    const f = plan[i];
    const call = at(f.callAtS);
    const end = at(f.endS);
    const ss = strokes[slot] ?? [];
    // You must have been rowing in THIS freeze: at least one stroke between its "Row!" and the call.
    const rowing = ss.filter((e) => e.t >= at(f.rowFromS) && e.t < call);
    const lastBefore = rowing[rowing.length - 1];
    if (!lastBefore) return { reactionS: null, early: false };
    // Early: the last stroke before the call was already easy.
    if (call - lastBefore.t <= 4000 && isEasy(slot, lastBefore)) return { reactionS: null, early: true };
    const firstEasy = ss.find((e) => e.t >= call && e.t < end && isEasy(slot, e));
    // Stopping also counts: no stroke for 1.8 cycles after the last one.
    const cycle = (lastBefore.driveTimeS + lastBefore.recoveryTimeS) * 1000 || 3000;
    const next = ss.find((e) => e.t > lastBefore.t);
    const gapEnd = lastBefore.t + 1.8 * cycle;
    let stopAt: number | null = null;
    if ((!next || next.t > gapEnd) && gapEnd < Math.min(end, nowMs)) {
      // Stopped before the call: that is going easy too early, not a perfect reaction.
      if (gapEnd < call) return { reactionS: null, early: true };
      stopAt = gapEnd;
    }
    const times = [firstEasy?.t, stopAt].filter((x): x is number => x !== undefined && x !== null);
    if (!times.length) return { reactionS: null, early: false };
    return { reactionS: Math.max(0, (Math.min(...times) - call) / 1000), early: false };
  };

  const finishFreeze = (i: number) => {
    for (const s of ctx.slots) res[s][i] = judge(i, s);
  };

  const pointsFor = (slot: Slot, upTo: number) => {
    let pts = 0;
    for (let i = 0; i < upTo; i++) {
      const reactions = Object.fromEntries(ctx.slots.map((s) => [s, res[s][i]?.reactionS ?? null]));
      pts += freezePlacePoints(reactions, 1 / plan.length)[slot].points;
      if (res[slot][i]?.early) pts -= Math.round(FREEZE_EARLY_PENALTY / plan.length);
    }
    return Math.max(0, pts);
  };

  return {
    id: 'freeze',
    name: t.freeze.name,
    rule: t.freeze.rule,
    icon: '❄️',
    durationS,
    mode: 'versus',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      if (!opts.plan) {
        // Same total length as promised, but random call moments and rates.
        const p = freezePlan(count, c.rng);
        const stretch = durationS / p[p.length - 1].endS;
        plan = p.map((f) => ({ rate: f.rate, rowFromS: f.rowFromS * stretch, callAtS: f.callAtS * stretch, endS: f.endS * stretch }));
      }
      for (const s of c.slots) {
        strokes[s] = [];
        res[s] = [];
      }
      current = 0;
      called = false;
      c.emit({ kind: 'voice', text: t.voice.freezeRow(numberWords(plan[0].rate)), interrupt: true });
    },

    onStroke(e) {
      if (!strokes[e.slot]) return;
      last[e.slot] = e;
      if (e.t >= ctx.startMs) strokes[e.slot].push(e);
    },

    onTick(now) {
      nowMs = now;
      const i = idx(now);
      if (i !== current) {
        finishFreeze(current);
        current = i;
        called = false;
        ctx.emit({ kind: 'voice', text: t.voice.freezeRow(numberWords(plan[i].rate)), interrupt: true });
      }
      if (!called && now >= at(plan[i].callAtS)) {
        called = true;
        ctx.emit({ kind: 'voice', text: t.voice.easy, interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'go' });
      }
    },

    call() {
      if (!ctx) return t.freeze.name;
      return called ? t.freeze.callEasy : t.hitTheRate.call(plan[current].rate);
    },

    intent() {
      if (!ctx) return {};
      return called ? { easy: true, targetRate: plan[current].rate } : { targetRate: plan[current].rate };
    },

    visual() {
      return ctx ? { kind: 'freeze', frozen: called } : undefined;
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const rate = isFresh(e, nowMs) ? rateOf(e) : undefined;
      const f = plan[current];
      const points = pointsFor(slot, current);
      if (!called) {
        return {
          rate,
          status: rate !== undefined ? rateStatus(rate, f.rate, ctx.tolerance, ctx.closeBand) : 'idle',
          points,
          gauge: rateGauge(rate, f.rate, ctx.tolerance, ctx.closeBand),
        };
      }
      // After the call: show who has frozen, in order.
      const now = Object.fromEntries(ctx.slots.map((s) => [s, judge(current, s)]));
      const places = freezePlacePoints(Object.fromEntries(ctx.slots.map((s) => [s, now[s].reactionS])), 1 / plan.length);
      const mine = now[slot];
      return {
        rate,
        status: mine.early ? 'off' : mine.reactionS !== null ? 'on' : 'close',
        big: { kind: 'text', text: mine.early ? t.freeze.early : mine.reactionS !== null ? t.freeze.place(places[slot].place!) : t.freeze.easyNow },
        badge: mine.reactionS !== null ? t.freeze.frozeIn(mine.reactionS) : undefined,
        points: points + places[slot].points,
      };
    },

    result(): RoundResult {
      if (current >= 0 && res[ctx.slots[0]]?.[current] === undefined) finishFreeze(current);
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const pts = pointsFor(slot, plan.length);
        const rs = res[slot].map((r) => r?.reactionS).filter((r): r is number => r !== null && r !== undefined);
        const firsts = plan.filter((_, i) => {
          const reactions = Object.fromEntries(ctx.slots.map((s) => [s, res[s][i]?.reactionS ?? null]));
          return freezePlacePoints(reactions)[slot].place === 1;
        }).length;
        perSlot[slot] = {
          points: withParticipation(pts, strokes[slot].length),
          hit: pts >= 500,
          reactionS: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
          hitShare: rs.length / plan.length,
          strokes: strokes[slot].length,
          note: res[slot].some((r) => r?.early) ? t.freeze.early : firsts ? t.freeze.firsts(firsts) : undefined,
        };
      }
      return { roundId: 'freeze', perSlot };
    },
  };
}
