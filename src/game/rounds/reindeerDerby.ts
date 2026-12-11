// Reindeer Derby (versus, quick game): sleighs race side by side in lanes to the flag, after the PM5's
// own boat race. Fair for everyone: a sleigh's speed is the rower's boat speed divided by their OWN
// warm-up speed, with the difference made bigger (config amp), so 10% faster than your warm-up is a
// 30% faster sleigh. Rudolph's pace sleigh reaches the flag exactly on the whistle: beat him!
// Points: up to 500 for how far you got + up to 500 for your place (1st = 500, last = 0;
// rowing alone: 500 for beating Rudolph).
// Speed comes from each stroke's own power (as a split), not the monitor's smoothed split, so it reacts
// at once. Each lane shows YOUR target split: "Beat 2:04" for a 2:10 warm-up (5% faster boat speed).
// No warm-up: your first 3 strokes of the event set your normal; until then your sleigh goes at speed 1.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { withParticipation } from '../scoring';
import { tunerHint } from '../gauge';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, ownPower, splitLabel, progressOf } from './common';
import { formatSplit, splitFromWatts } from '../../erg/physics';

/** Sleigh speed (1 = your warm-up speed) from a stroke's split and your warm-up split. */
export function sleighSpeed(paceS500: number, baseSplitS500: number): number {
  const cfg = config.rounds.reindeerDerby;
  if (!(paceS500 > 0) || !(baseSplitS500 > 0)) return 0;
  const ratio = baseSplitS500 / paceS500; // boat speed / warm-up boat speed
  return Math.max(cfg.minSpeed, Math.min(cfg.maxSpeed, 1 + cfg.amp * (ratio - 1)));
}

/** Places: finished sleighs by finishing time, then the rest by distance. Ties share the better place. */
export function derbyPlaces(rows: { slot: Slot; dist: number; finishedAt: number | null }[]): Record<number, number> {
  const key = (r: (typeof rows)[number]) => (r.finishedAt !== null ? -1e12 + r.finishedAt : -r.dist);
  const sorted = [...rows].sort((a, b) => key(a) - key(b));
  const places: Record<number, number> = {};
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    places[r.slot] = prev && key(prev) === key(r) ? places[prev.slot] : i + 1;
  });
  return places;
}

export function createReindeerDerby(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.reindeerDerby;
  let ctx: RoundContext;
  let nowMs = 0;
  let lastTick = 0;
  let sprintCalled = false;
  const dist: Record<number, number> = {};          // in "seconds at your warm-up speed"
  const finishedAt: Record<number, number | null> = {};
  const fast: Record<number, boolean[]> = {};       // per stroke: at least your warm-up speed?
  const last: Record<number, StrokeEvent | undefined> = {};

  const course = () => ctx.durationS * cfg.course;
  let own: ReturnType<typeof ownPower>;
  /** Sleigh speed for a stroke: its own split against your normal split (speed 1 until we know it). */
  const strokeSpeed = (slot: Slot, e: StrokeEvent) => {
    const base = own.get(slot);
    return base ? sleighSpeed(splitFromWatts(e.powerW), splitFromWatts(base)) : 1;
  };
  const speedOf = (slot: Slot, now: number) => {
    const e = last[slot];
    return isFresh(e, now) ? strokeSpeed(slot, e) : 0;
  };
  const places = () => derbyPlaces(ctx.slots.map((s) => ({ slot: s, dist: dist[s], finishedAt: finishedAt[s] })));
  const rudolph = () => course() * progressOf(ctx, nowMs);
  const placeShare = (slot: Slot, place: number) => {
    const n = ctx.slots.length;
    if (n === 1) return dist[slot] >= rudolph() && dist[slot] > 0 ? 1 : 0;
    return (n - place) / (n - 1);
  };
  /** Points so far: distance in full, the place share growing with the time (final at the whistle). */
  const pointsFor = (slot: Slot, place: number, grow: number) =>
    !fast[slot].length ? 0 : Math.round(500 * Math.min(1, dist[slot] / course()) + 500 * placeShare(slot, place) * grow);
  const gaugeFor = (slot: Slot): Gauge => {
    const e = last[slot];
    const base = own.get(slot);
    if (!base) return { kind: 'split', value: undefined, target: 120, tolerance: 1, closeBand: 1, span: 10, label: t.quick.finding };
    // "Beat" = beatPct of your normal boat speed, as a split.
    const target = splitFromWatts(base) / (cfg.beatPct / 100);
    const value = isFresh(e, nowMs) ? splitFromWatts(e.powerW) : undefined;
    return { kind: 'split', value, target, tolerance: 0, closeBand: 2.5, span: 8, atLeast: true, label: t.quick.beat(splitLabel(target)) };
  };
  const sprinting = () => !!ctx && nowMs >= ctx.startMs + (ctx.durationS - cfg.sprintS * ctx.timeScale) * 1000;

  return {
    id: 'reindeerDerby',
    name: t.reindeerDerby.name,
    rule: t.reindeerDerby.rule,
    icon: '🛷',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'versus',

    start(c) {
      ctx = c;
      nowMs = lastTick = c.startMs;
      sprintCalled = false;
      own = ownPower(c);
      for (const s of c.slots) {
        dist[s] = 0;
        finishedAt[s] = null;
        fast[s] = [];
      }
      c.emit({ kind: 'voice', text: t.voice.derby, interrupt: true });
    },

    onStroke(e) {
      if (!fast[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      own.add(e.slot, e.powerW);
      fast[e.slot].push(strokeSpeed(e.slot, e) >= 1);
    },

    onTick(now) {
      const end = ctx.startMs + ctx.durationS * 1000;
      const to = Math.min(now, end);
      const dt = Math.max(0, to - Math.max(lastTick, ctx.startMs)) / 1000;
      // Sleighs keep moving between strokes at the speed of the last stroke (smooth on screen).
      if (dt > 0) {
        for (const s of ctx.slots) {
          if (finishedAt[s] !== null) continue;
          dist[s] += speedOf(s, now) * dt;
          if (dist[s] >= course()) {
            dist[s] = course();
            finishedAt[s] = to;
            ctx.emit({ kind: 'sfx', name: 'bells' });
          }
        }
      }
      lastTick = Math.max(lastTick, now);
      nowMs = now;
      if (!sprintCalled && sprinting()) {
        sprintCalled = true;
        ctx.emit({ kind: 'voice', text: t.voice.derbySprint, interrupt: true });
      }
    },

    call() {
      return sprinting() ? t.reindeerDerby.sprint : t.reindeerDerby.call;
    },

    intent() {
      return { targetRate: sprinting() ? 28 : 24, pressure: sprinting() ? 1.4 : 1.22 };
    },

    done() {
      return !!ctx && ctx.slots.every((s) => finishedAt[s] !== null);
    },

    liveView(slot: Slot): LaneView {
      const pl = places();
      const gauge = gaugeFor(slot);
      const e = last[slot];
      const moving = isFresh(e, nowMs);
      const n = ctx.slots.length;
      return {
        rate: moving ? Math.round(e.instRate) : undefined,
        status: finishedAt[slot] !== null ? 'on' : moving ? tunerHint(gauge).cls : 'idle',
        big: n > 1
          ? { kind: 'text', text: t.reindeerDerby.place(pl[slot]), sub: t.reindeerDerby.sub }
          : { kind: 'text', text: dist[slot] > 0 && dist[slot] >= rudolph() ? t.reindeerDerby.ahead : t.reindeerDerby.chase, sub: t.reindeerDerby.rudolph },
        badge: finishedAt[slot] !== null ? t.reindeerDerby.finished : n === 1 && dist[slot] >= rudolph() && dist[slot] > 0 ? t.reindeerDerby.beatRudolph : undefined,
        points: pointsFor(slot, pl[slot], progressOf(ctx, nowMs)),
        gauge,
      };
    },

    visual() {
      if (!ctx) return undefined;
      const pl = places();
      return {
        kind: 'derby',
        sleighs: ctx.slots.map((s) => ({ slot: s, pos: Math.min(1, dist[s] / course()), place: pl[s], finished: finishedAt[s] !== null })),
        rudolph: Math.min(1, rudolph() / course()),
        sprint: sprinting(),
      };
    },

    result(): RoundResult {
      nowMs = Math.max(nowMs, ctx.startMs + ctx.durationS * 1000);
      const pl = places();
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const xs = fast[slot];
        perSlot[slot] = {
          points: withParticipation(pointsFor(slot, pl[slot], 1), xs.length),
          hit: xs.length > 0 && (ctx.slots.length > 1 ? pl[slot] === 1 : placeShare(slot, 1) === 1),
          reactionS: null,
          hitShare: xs.length ? xs.filter(Boolean).length / xs.length : 0,
          strokes: xs.length,
          note: t.reindeerDerby.note(pl[slot], ctx.slots.length, Math.round(Math.min(1, dist[slot] / course()) * 100)),
        };
      }
      return { roundId: 'reindeerDerby', perSlot };
    },
  };
}
