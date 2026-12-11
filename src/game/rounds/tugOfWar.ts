// Tug of War (versus, two sides): a rope with a Christmas cracker in the middle. Every stroke that
// follows the call (the called rate, and at least your own normal power) pulls the rope towards
// your side. Sides of different sizes are fair: each side's pull is its members' AVERAGE.
// The call changes every 15 s. At the end the cracker snaps on the winning side.
// Points: up to 600 for your share of on-target strokes, +400 if your side wins (+200 each in a draw).

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { isOnTarget, withParticipation } from '../scoring';
import { tunerHint } from '../gauge';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateOf } from './common';

/** The two sides: from the planner, or every other player if none were given. */
export function tugSides(slots: Slot[], groups?: Slot[][]): [Slot[], Slot[]] {
  if (groups && groups.length === 2 && groups[0].length && groups[1].length) return [groups[0], groups[1]];
  return [slots.filter((_, i) => i % 2 === 0), slots.filter((_, i) => i % 2 === 1)];
}

/** Rope position from the two sides' pulls: -1 = fully to the left side, 1 = fully to the right. */
export function ropePos(leftPull: number, rightPull: number): number {
  return Math.tanh((rightPull - leftPull) / 6);
}

export function createTugOfWar(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.tugOfWar;
  let ctx: RoundContext;
  let nowMs = 0;
  let sides: [Slot[], Slot[]] = [[], []];
  let calls: number[] = [];
  let called = -1;
  let leader: -1 | 0 | 1 = 0;
  const on: Record<number, boolean[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const callIndex = (tMs: number) => Math.max(0, Math.min(calls.length - 1, Math.floor((tMs - ctx.startMs) / (cfg.changeS * 1000 * ctx.timeScale))));
  const targetAt = (tMs: number) => calls[callIndex(tMs)] ?? cfg.rates[0];
  const pctOf = (slot: Slot, e: StrokeEvent) => Math.round((e.powerW / ctx.baselines[slot].powerW) * 100);
  const pullOf = (side: Slot[]) => side.reduce((a, s) => a + (on[s] ?? []).filter(Boolean).length, 0) / Math.max(1, side.length);
  const pos = () => ropePos(pullOf(sides[0]), pullOf(sides[1]));
  const sideOf = (slot: Slot) => (sides[0].includes(slot) ? 0 : 1);
  /** Who is winning: 0 left, 1 right, -1 a draw. */
  const winner = (): -1 | 0 | 1 => {
    const d = pullOf(sides[1]) - pullOf(sides[0]);
    return Math.abs(d) < 0.5 ? -1 : d > 0 ? 1 : 0;
  };
  /** The tuner: the rate first; once the rate is right, the pressure (at least your normal power). */
  const laneGauge = (slot: Slot, e: StrokeEvent | undefined): Gauge | undefined => {
    const target = targetAt(nowMs);
    const rate = e ? rateOf(e) : undefined;
    if (rate === undefined || !isOnTarget(rate, target, ctx.tolerance)) {
      return { kind: 'rate', value: rate, target, tolerance: ctx.tolerance, closeBand: ctx.closeBand, span: 5 };
    }
    return { kind: 'pressure', value: pctOf(slot, e!), target: Math.round(cfg.pressure * 100), tolerance: 0, closeBand: 10, span: 40, atLeast: true, label: `${Math.round(cfg.pressure * 100)}%` };
  };
  const pointsFor = (slot: Slot, final: boolean) => {
    const xs = on[slot] ?? [];
    const share = xs.length ? xs.filter(Boolean).length / xs.length : 0;
    const w = winner();
    const bonus = !final ? 0 : w === -1 ? cfg.winPoints / 2 : w === sideOf(slot) ? cfg.winPoints : 0;
    return Math.round((1000 - cfg.winPoints) * share + bonus);
  };

  return {
    id: 'tugOfWar',
    name: t.tugOfWar.name,
    rule: t.tugOfWar.rule,
    icon: '🪢',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'versus',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      sides = tugSides(c.slots, c.groups);
      // One call per 15 s, never the same rate twice in a row.
      const n = Math.max(1, Math.ceil(c.durationS / (cfg.changeS * c.timeScale)));
      calls = [];
      for (let i = 0; i < n; i++) {
        const options = cfg.rates.filter((r) => r !== calls[i - 1]);
        calls.push(options[Math.floor(c.rng() * options.length)]);
      }
      for (const s of c.slots) on[s] = [];
      called = 0;
      c.emit({ kind: 'voice', text: t.voice.tug(numberWords(calls[0])), interrupt: true });
    },

    onStroke(e) {
      if (!on[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      const ok = isOnTarget(rateOf(e), targetAt(e.t), ctx.tolerance) && e.powerW >= ctx.baselines[e.slot].powerW * cfg.pressure;
      on[e.slot].push(ok);
      // A whoosh when the rope changes hands.
      const w = winner();
      if (w !== -1 && w !== leader) ctx.emit({ kind: 'sfx', name: 'whoosh' });
      if (w !== -1) leader = w;
    },

    onTick(now) {
      nowMs = now;
      const i = callIndex(now);
      if (i !== called) {
        called = i;
        ctx.emit({ kind: 'voice', text: t.voice.tug(numberWords(calls[i])), interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'tick' });
      }
    },

    call() {
      return t.tugOfWar.call(ctx ? targetAt(nowMs) : cfg.rates[1]);
    },

    intent() {
      return { targetRate: ctx ? targetAt(nowMs) : cfg.rates[1], pressure: cfg.pressure + 0.05 };
    },

    visual() {
      if (!ctx) return undefined;
      const ended = nowMs >= ctx.startMs + ctx.durationS * 1000 - 500;
      const w = winner();
      return {
        kind: 'tug', pos: pos(), left: t.tugOfWar.sides[0], right: t.tugOfWar.sides[1],
        snapped: ended && w !== -1 ? (w === 0 ? 'left' : 'right') : undefined,
      };
    },

    liveView(slot: Slot): LaneView {
      const e = isFresh(last[slot], nowMs) ? last[slot] : undefined;
      const gauge = laneGauge(slot, e);
      return {
        rate: e ? rateOf(e) : undefined,
        status: e && gauge ? tunerHint(gauge).cls : 'idle',
        badge: t.tugOfWar.sides[sideOf(slot)],
        points: pointsFor(slot, false),
        gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      const w = winner();
      for (const slot of ctx.slots) {
        const xs = on[slot];
        const share = xs.length ? xs.filter(Boolean).length / xs.length : 0;
        const won = w === -1 ? null : w === sideOf(slot);
        perSlot[slot] = {
          points: withParticipation(pointsFor(slot, true), xs.length),
          hit: xs.length > 0 && won === true,
          reactionS: null,
          hitShare: share,
          strokes: xs.length,
          note: t.tugOfWar.note(won, Math.round(share * 100)),
        };
      }
      const groups = sides.map((members, i) => ({
        name: t.tugOfWar.sides[i],
        members,
        points: Math.round(members.reduce((a, s) => a + perSlot[s].points, 0) / Math.max(1, members.length)),
        won: w === i,
      }));
      return { roundId: 'tugOfWar', perSlot, groups };
    },
  };
}
