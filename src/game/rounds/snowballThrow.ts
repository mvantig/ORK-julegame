// Snowball Throw (quick game): every stroke throws a snowball at a target, after the PM5's darts game.
// The voice calls Soft / Normal / Big (80 / 100 / 120% of your OWN warm-up power), changing every 15 s.
// Each lane shows it as YOUR target split (warm-up 2:10 → Soft 2:20, Normal 2:10, Big 2:02) and each
// stroke's own split (from that stroke's power, so it reacts at once, not the monitor's smoothed split).
// No warm-up: your first 3 strokes of the event set your normal (see ownPower).
// How close the stroke's power is to the call decides where the snowball lands: spot on is the
// bullseye (50), then 25, 10 or a miss. Too hard lands high, too soft lands low.
// Points: average ring score per throw x 20, so every throw counts the same at any rate (max 1000).

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { withParticipation } from '../scoring';
import { tunerHint } from '../gauge';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, ownPower, splitLabel, rateOf } from './common';
import { formatSplit, splitFromWatts } from '../../erg/physics';

const LEVEL_NAMES = ['soft', 'normal', 'big'] as const;

/** The bullseye's half-width in percent of the called power: Easy 7.5, Normal 5, Hard 3.75. */
export const bullPct = (rateTolerance: number) => (5 + 5 * rateTolerance) / 2;

/** Ring for a throw: 0 = bullseye, 1 = 25, 2 = 10, 3 = miss. errPct = how far off the call, in percent. */
export function ringFor(errPct: number, bull: number): number {
  const cfg = config.rounds.snowballThrow;
  const d = Math.abs(errPct);
  if (d <= bull + 1e-9) return 0;
  if (d <= bull * cfg.innerX + 1e-9) return 1;
  if (d <= bull * cfg.outerX + 1e-9) return 2;
  return 3;
}

export function createSnowballThrow(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.snowballThrow;
  let ctx: RoundContext;
  let nowMs = 0;
  let calls: { atMs: number; level: number }[] = [];
  let called = -1;
  let nextId = 1;
  let lastBullSfx = 0;
  let own: ReturnType<typeof ownPower>;
  const rings: Record<number, number[]> = {};
  const lastCall: Record<number, number> = {};       // the call of each rower's latest throw
  const recent: { slot: Slot; x: number; y: number; ring: number; id: number }[] = [];
  const last: Record<number, StrokeEvent | undefined> = {};

  const callAt = (tMs: number) => {
    let i = 0;
    calls.forEach((c, k) => { if (tMs >= c.atMs) i = k; });
    return i;
  };
  const levelAt = (tMs: number) => calls[callAt(tMs)]?.level ?? 1;
  const levelName = (lvl: number) => LEVEL_NAMES[Math.max(0, cfg.levels.indexOf(lvl))];
  const pctOf = (slot: Slot, e: StrokeEvent) => {
    const base = own.get(slot);
    return base ? (e.powerW / base) * 100 : undefined;
  };
  const scoreOf = (slot: Slot) => {
    const xs = rings[slot] ?? [];
    if (!xs.length) return 0;
    const sum = xs.reduce((a, r) => a + (cfg.ring[r] ?? 0), 0);
    return Math.round((sum / xs.length) * (1000 / cfg.ring[0]));
  };
  /** The tuner in splits: your target split for the call, and this stroke's split. Rings: a power
   *  error of b% is about b/3 % on the split. */
  const gaugeFor = (slot: Slot, lvl: number, e: StrokeEvent | undefined): Gauge => {
    const base = own.get(slot);
    const name = t.snowballThrow.levels[levelName(lvl)];
    if (!base) return { kind: 'split', value: undefined, target: 120, tolerance: 1, closeBand: 1, span: 10, label: t.quick.finding };
    const target = splitFromWatts(base * lvl);
    const b = (target * bullPct(ctx.tolerance)) / 300;
    return {
      kind: 'split', value: e ? splitFromWatts(e.powerW) : undefined, target, tolerance: b, closeBand: b * (cfg.outerX - 1),
      span: Math.max(6, b * cfg.outerX * 1.6), label: `${name} ${splitLabel(target)}`,
    };
  };

  return {
    id: 'snowballThrow',
    name: t.snowballThrow.name,
    rule: t.snowballThrow.rule,
    icon: '🎯',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      calls = [];
      recent.length = 0;
      // Normal first (easy to find), then a different call every changeS seconds.
      const end = c.startMs + c.durationS * 1000;
      for (let at = c.startMs; at < end - 5000 * c.timeScale; at += cfg.changeS * 1000 * c.timeScale) {
        const prev = calls[calls.length - 1]?.level;
        const options = calls.length ? cfg.levels.filter((l) => l !== prev) : [1];
        calls.push({ atMs: at, level: options[Math.floor(c.rng() * options.length)] });
      }
      own = ownPower(c);
      for (const s of c.slots) rings[s] = [];
      called = 0;
      c.emit({ kind: 'voice', text: t.voice.throwLevel(levelName(calls[0].level)), interrupt: true });
    },

    onStroke(e) {
      if (!rings[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs || e.t > ctx.startMs + ctx.durationS * 1000) return;
      own.add(e.slot, e.powerW);
      const pct = pctOf(e.slot, e);
      if (pct === undefined) return; // still finding this rower's normal
      const i = callAt(e.t);
      // Just after a new call: a moment to change pressure (the first call starts at GO, no wait).
      if (i > 0 && e.t < calls[i].atMs + cfg.settleS * 1000 * ctx.timeScale) return;
      const lvl = calls[i].level;
      const errPct = ((pct - lvl * 100) / (lvl * 100)) * 100;
      const b = bullPct(ctx.tolerance);
      const ring = ringFor(errPct, b);
      rings[e.slot].push(ring);
      lastCall[e.slot] = i;
      // Where it lands: up/down from the power, a little left/right for the look.
      const y = Math.max(-1, Math.min(1, errPct / (b * cfg.outerX * 1.15)));
      const x = (ctx.rng() - 0.5) * (0.25 + Math.abs(y) * 0.6);
      recent.push({ slot: e.slot, x, y, ring, id: nextId++ });
      // Keep the latest few per rower on the target.
      const mine = recent.filter((r) => r.slot === e.slot);
      if (mine.length > cfg.keep) recent.splice(recent.indexOf(mine[0]), 1);
      if (ring === 0 && e.t - lastBullSfx > 700) {
        lastBullSfx = e.t;
        ctx.emit({ kind: 'sfx', name: 'pop' });
      }
    },

    onTick(now) {
      nowMs = now;
      const i = callAt(now);
      if (i !== called) {
        called = i;
        ctx.emit({ kind: 'voice', text: t.voice.throwLevel(levelName(calls[i].level)), interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'tick' });
      }
    },

    call() {
      const lvl = ctx ? levelAt(nowMs) : 1;
      return t.snowballThrow.call(t.snowballThrow.levels[levelName(lvl)]);
    },

    intent() {
      return { targetRate: cfg.rate, pressure: ctx ? levelAt(nowMs) : 1 };
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const fresh = isFresh(e, nowMs);
      const gauge = gaugeFor(slot, levelAt(nowMs), fresh ? e : undefined);
      const xs = rings[slot] ?? [];
      // A new call: the old throw's word goes until the first throw at the new call.
      const lastRing = lastCall[slot] === callAt(nowMs) ? xs[xs.length - 1] : undefined;
      return {
        rate: fresh ? rateOf(e) : undefined,
        status: fresh && own.get(slot) ? tunerHint(gauge).cls : 'idle',
        // One big number: this stroke's split (from its own power, so it is instant).
        big: { kind: 'text', text: fresh ? formatSplit(splitFromWatts(e.powerW)) : '–:––', sub: t.quick.yourSplit },
        badge: lastRing === undefined ? undefined : t.snowballThrow.rings[lastRing],
        points: scoreOf(slot),
        gauge,
      };
    },

    visual() {
      if (!ctx) return undefined;
      const lvl = levelAt(nowMs);
      return { kind: 'throw', level: `${t.snowballThrow.levels[levelName(lvl)]} ${Math.round(lvl * 100)}%`, throws: [...recent] };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const xs = rings[slot];
        const bulls = xs.filter((r) => r === 0).length;
        const pts = scoreOf(slot);
        perSlot[slot] = {
          points: withParticipation(pts, xs.length),
          hit: pts >= 500,
          reactionS: null,
          hitShare: xs.length ? xs.filter((r) => r <= 1).length / xs.length : 0,
          strokes: xs.length,
          note: t.snowballThrow.note(bulls, xs.length),
        };
      }
      return { roundId: 'snowballThrow', perSlot };
    },
  };
}
