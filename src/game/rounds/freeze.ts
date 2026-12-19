// Round type 4: Freeze! (versus)
// Row at a called rate; at a random moment the voice shouts "EASY!". The first player who stops pulling
// (a stroke at under half their own power from just before the call) or stops rowing wins most points: 1st 1000, 2nd 800, 3rd 600, 4th 400 (shared over 2-3 freezes in one round).
// Going easy BEFORE the call does not count: "Too early, elf!" and a small penalty.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { FREEZE_EARLY_PENALTY, freezePlacePoints, rateStatus, withParticipation } from '../scoring';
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
  // After the last freeze everyone holds still for a few seconds, so a stop at the very end can be seen too.
  const durationS = plan[plan.length - 1].endS + cfg.settleS;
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
  const median = (xs: number[]) => {
    const v = [...xs].sort((a, b) => a - b);
    return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 0;
  };

  /** Someone's stroke cycle in ms: the median of their last 4 strokes before the call (3 s if unknown). */
  const cycleOf = (rowing: StrokeEvent[]) =>
    median(rowing.slice(-4).map((e) => (e.driveTimeS + e.recoveryTimeS) * 1000).filter((c) => c > 0)) || 3000;

  /**
   * Work out who froze when, for one freeze. Each rower is compared with THEMSELVES just before the call
   * (19 Dec 2026 club test: the old fixed 30 W line meant strong rowers who eased to 50-70 W never counted).
   * - Easing off: a stroke in the EASY window at under half their power of the last strokes before the call.
   * - Stopping: no stroke for 1.4 stroke cycles. The stop may start any time in the EASY window; the gap may
   *   run past it (people sit still until "Row!"), so the result is only final a few seconds later.
   */
  const judge = (i: number, slot: Slot): SlotFreeze => {
    const f = plan[i];
    const call = at(f.callAtS);
    const end = at(f.endS);
    const ss = strokes[slot] ?? [];
    // You must have been rowing in THIS freeze: at least one stroke between its "Row!" and the call.
    const rowing = ss.filter((e) => e.t >= at(f.rowFromS) && e.t < call);
    const lastBefore = rowing[rowing.length - 1];
    if (!lastBefore) return { reactionS: null, early: false };
    const recent = rowing.slice(-4);
    const cycle = cycleOf(rowing);
    const gap = cfg.stopCycles * cycle;
    // Early: the last stroke before the call was already much lighter than the ones before it.
    const prior = rowing.slice(-5, -1).map((e) => e.powerW);
    if (call - lastBefore.t <= 4000 && prior.length >= 2 && lastBefore.powerW < cfg.easyShare * median(prior)) {
      return { reactionS: null, early: true };
    }
    const refW = median(recent.map((e) => e.powerW));
    const after = ss.filter((e) => e.t > lastBefore.t);
    // Stopped before the call: that is going easy too early, not a perfect reaction.
    if ((!after[0] && lastBefore.t + gap < Math.min(call, nowMs)) || (after[0] && after[0].t > lastBefore.t + gap && lastBefore.t + gap < call)) {
      return { reactionS: null, early: true };
    }
    const times: number[] = [];
    const firstEasy = after.find((e) => e.t >= call && e.t < end && e.powerW < cfg.easyShare * refW);
    if (firstEasy) times.push(firstEasy.t);
    // Stopping: the first stroke (from the last one before the call) followed by a long gap. The moment they
    // stopped is when their next stroke was due.
    const seq = [lastBefore, ...after];
    for (let k = 0; k < seq.length && seq[k].t < end; k++) {
      const next = seq[k + 1];
      if (next ? next.t > seq[k].t + gap : seq[k].t + gap <= nowMs) {
        times.push(Math.max(call, seq[k].t + cycle));
        break;
      }
    }
    if (!times.length) return { reactionS: null, early: false };
    return { reactionS: Math.max(0, (Math.min(...times) - call) / 1000), early: false };
  };

  const finishFreeze = (i: number) => {
    for (const s of ctx.slots) res[s][i] = judge(i, s);
  };
  /**
   * A freeze is final once nobody's stop can still appear: every rower's last stroke in the window is followed
   * by another stroke, or by a gap long enough to be a stop at their own stroke rate (so slow rowers are not
   * cut off, Codex review of #46), and at most 10 s after the window.
   */
  const settled = (i: number, now: number) => {
    const f = plan[i];
    const end = at(f.endS);
    if (now < end) return false;
    if (now >= end + 10_000 * ctx.timeScale) return true;
    return ctx.slots.every((slot) => {
      const ss = strokes[slot] ?? [];
      const inWindow = ss.filter((e) => e.t >= at(f.rowFromS) && e.t < end);
      const last = inWindow[inWindow.length - 1];
      if (!last || ss.some((e) => e.t > last.t)) return true;
      const gap = cfg.stopCycles * cycleOf(ss.filter((e) => e.t >= at(f.rowFromS) && e.t < at(f.callAtS)));
      return now >= last.t + gap;
    });
  };
  const resultOf = (slot: Slot, i: number) => res[slot][i] ?? judge(i, slot);

  const pointsFor = (slot: Slot, upTo: number) => {
    let pts = 0;
    for (let i = 0; i < upTo; i++) {
      const reactions = Object.fromEntries(ctx.slots.map((s) => [s, resultOf(s, i).reactionS]));
      pts += freezePlacePoints(reactions, 1 / plan.length)[slot].points;
      if (resultOf(slot, i).early) pts -= Math.round(FREEZE_EARLY_PENALTY / plan.length);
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
        const stretch = (durationS - cfg.settleS) / p[p.length - 1].endS;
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
      for (let k = 0; k < plan.length; k++) if (res[ctx.slots[0]][k] === undefined && settled(k, now)) finishFreeze(k);
      if (i !== current) {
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
      for (let k = 0; k < plan.length; k++) if (res[ctx.slots[0]]?.[k] === undefined) finishFreeze(k);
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
