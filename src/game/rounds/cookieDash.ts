// Elf Cookie Dash (quick game): every rower is an elf, after the PM5's fish game. Your elf's height
// follows each stroke's power against your OWN warm-up: under 85% = LOW, 85-115% = MID, over 115% = HIGH.
// Cookies (and later lumps of coal) float in from the right at one of the three heights, the same
// ones for everybody, and you see each one about two strokes before it arrives. Be at the cookie's
// height when it reaches you to eat it; bump into coal and it counts against you.
// Points: (cookies eaten - coal) / cookies on offer x 1000.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { withParticipation } from '../scoring';
import { tunerHint } from '../gauge';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateOf } from './common';

export interface CookieItem { id: number; atMs: number; cookie: number; coal: number | null }

/** Height for a stroke: 0 LOW, 1 MID, 2 HIGH from the power as a share of your warm-up power. */
export function heightFor(share: number): number {
  const cfg = config.rounds.cookieDash;
  return share < cfg.low ? 0 : share > cfg.high ? 2 : 1;
}

/** The cookies and coal for one round: the same for every elf. Never the same height three times in a row. */
export function cookiePlan(startMs: number, durationS: number, timeScale: number, rng: () => number): CookieItem[] {
  const cfg = config.rounds.cookieDash;
  const items: CookieItem[] = [];
  const end = startMs + durationS * 1000 - 500;
  for (let at = startMs + cfg.firstS * 1000 * timeScale, id = 1; at <= end; at += cfg.gapS * 1000 * timeScale, id++) {
    const prev = items.slice(-2).map((i) => i.cookie);
    let options = [0, 1, 2];
    if (prev.length === 2 && prev[0] === prev[1]) options = options.filter((h) => h !== prev[0]);
    const cookie = options[Math.floor(rng() * options.length)];
    let coal: number | null = null;
    if (at >= startMs + cfg.coalFromS * 1000 * timeScale && rng() < cfg.coalChance) {
      const others = [0, 1, 2].filter((h) => h !== cookie);
      coal = others[Math.floor(rng() * others.length)];
    }
    items.push({ id, atMs: at, cookie, coal });
  }
  return items;
}

export function createCookieDash(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.cookieDash;
  let ctx: RoundContext;
  let nowMs = 0;
  let items: CookieItem[] = [];
  let next = 0;                                     // first item not yet reached
  let lastMunchSfx = 0;
  const height: Record<number, number> = {};
  const eaten: Record<number, number> = {};
  const coal: Record<number, number> = {};
  const strokes: Record<number, number> = {};
  const munch: Record<number, { kind: 'cookie' | 'coal'; t: number } | undefined> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const scoreOf = (slot: Slot, of: number) => (of ? Math.round((1000 * Math.max(0, eaten[slot] - coal[slot])) / of) : 0);
  const upcoming = () => items[next];
  const gaugeFor = (slot: Slot): Gauge => {
    const e = last[slot];
    const pct = isFresh(e, nowMs) ? Math.round((e.powerW / ctx.baselines[slot].powerW) * 100) : undefined;
    const h = upcoming()?.cookie ?? 1;
    const label = t.cookieDash.heights[h];
    if (h === 0) return { kind: 'pressure', value: pct, target: 70, tolerance: 15, closeBand: 8, span: 45, label };
    if (h === 2) return { kind: 'pressure', value: pct, target: 125, tolerance: 10, closeBand: 8, span: 45, atLeast: true, label };
    return { kind: 'pressure', value: pct, target: 100, tolerance: 15, closeBand: 8, span: 45, label };
  };

  return {
    id: 'cookieDash',
    name: t.cookieDash.name,
    rule: t.cookieDash.rule,
    icon: '🍪',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      items = cookiePlan(c.startMs, c.durationS, c.timeScale, c.rng);
      next = 0;
      for (const s of c.slots) {
        // Until the first stroke: the height of the last stroke before GO, else on the ground.
        const e = last[s];
        height[s] = e && isFresh(e, c.startMs) ? heightFor(e.powerW / c.baselines[s].powerW) : 0;
        eaten[s] = 0;
        coal[s] = 0;
        strokes[s] = 0;
      }
      c.emit({ kind: 'voice', text: t.voice.cookies, interrupt: true });
    },

    onStroke(e) {
      last[e.slot] = e;
      if (!ctx || height[e.slot] === undefined) return;
      height[e.slot] = heightFor(e.powerW / ctx.baselines[e.slot].powerW);
      if (e.t >= ctx.startMs) strokes[e.slot]++;
    },

    onTick(now) {
      nowMs = now;
      // No strokes for a while: the elf floats down to the ground.
      for (const s of ctx.slots) if (!isFresh(last[s], now)) height[s] = 0;
      let munched = false;
      while (next < items.length && items[next].atMs <= now) {
        const it = items[next++];
        for (const s of ctx.slots) {
          if (height[s] === it.cookie) {
            eaten[s]++;
            munch[s] = { kind: 'cookie', t: now };
            munched = true;
          } else if (height[s] === it.coal) {
            coal[s]++;
            munch[s] = { kind: 'coal', t: now };
          }
        }
      }
      if (munched && now - lastMunchSfx > 600) {
        lastMunchSfx = now;
        ctx.emit({ kind: 'sfx', name: 'pop' });
      }
    },

    call() {
      return t.cookieDash.call;
    },

    intent() {
      // Bots react a second or two late, so they aim for the next cookie that is still a little way off.
      const it = items.find((i) => i.atMs > nowMs + 1800) ?? upcoming();
      return { targetRate: 22, pressure: cfg.pressure[it?.cookie ?? 1] };
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const fresh = isFresh(e, nowMs);
      const gauge = gaugeFor(slot);
      return {
        rate: fresh ? rateOf(e) : undefined,
        status: fresh ? tunerHint(gauge).cls : 'idle',
        big: { kind: 'text', text: `🍪 ${eaten[slot] ?? 0}`, sub: t.cookieDash.sub },
        badge: coal[slot] ? `⚫ ${coal[slot]}` : undefined,
        points: scoreOf(slot, items.length),
        gauge,
      };
    },

    visual() {
      if (!ctx) return undefined;
      const lead = cfg.leadS * 1000 * ctx.timeScale;
      const shown: { id: number; x: number; h: number; coal: boolean }[] = [];
      for (const it of items) {
        const x = (it.atMs - nowMs) / lead;
        if (x > 1.05 || x < -0.08) continue;
        // An eaten cookie disappears for everyone only once it has passed the elves.
        shown.push({ id: it.id * 2, x, h: it.cookie, coal: false });
        if (it.coal !== null) shown.push({ id: it.id * 2 + 1, x, h: it.coal, coal: true });
      }
      return {
        kind: 'cookies',
        elves: ctx.slots.map((s) => {
          const m = munch[s];
          return { slot: s, h: height[s], munch: m && nowMs - m.t < 700 ? m.kind : null };
        }),
        items: shown,
      };
    },

    result(): RoundResult {
      nowMs = Math.max(nowMs, ctx.startMs + ctx.durationS * 1000);
      const perSlot: RoundResult['perSlot'] = {};
      const of = items.length;
      for (const slot of ctx.slots) {
        perSlot[slot] = {
          points: withParticipation(scoreOf(slot, of), strokes[slot]),
          hit: of > 0 && eaten[slot] / of >= 0.6,
          reactionS: null,
          hitShare: of ? eaten[slot] / of : 0,
          strokes: strokes[slot],
          note: t.cookieDash.note(eaten[slot], coal[slot], of),
        };
      }
      return { roundId: 'cookieDash', perSlot };
    },
  };
}
