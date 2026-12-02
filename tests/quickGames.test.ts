// Quick games: Reindeer Derby, Snowball Throw and Elf Cookie Dash (1-minute events after the PM5's games).
import { describe, expect, it } from 'vitest';
import { seededRng } from '../src/game/rng';
import { simulateGame } from '../src/game/simulate';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { OBJECTIVES, createRound, objective } from '../src/game/rounds';
import { planRandom, READY_SESSIONS } from '../src/game/session';
import { createReindeerDerby, derbyPlaces, sleighSpeed } from '../src/game/rounds/reindeerDerby';
import { bullPct, createSnowballThrow, ringFor } from '../src/game/rounds/snowballThrow';
import { cookiePlan, createCookieDash, heightFor } from '../src/game/rounds/cookieDash';
import type { Slot, StrokeEvent } from '../src/erg/types';
import type { Effect, RoundContext, RoundType } from '../src/game/types';
import { formatSplit, splitFromWatts } from '../src/erg/physics';
import { tunerHint } from '../src/game/gauge';
import { splitLabel } from '../src/game/rounds/common';
import { t } from '../src/i18n';

const base = { ...DEFAULT_BASELINE, measured: true };
const QUICK = ['reindeerDerby', 'snowballThrow', 'cookieDash'];

function ctx(slots: Slot[], durationS: number, effects: Effect[] = []): RoundContext {
  const baselines: Record<number, typeof base> = {};
  for (const s of slots) baselines[s] = { ...base };
  return { slots, baselines, tolerance: 1, closeBand: 1.5, durationS, timeScale: 1, startMs: 0, rng: seededRng(7), emit: (e) => effects.push(e) };
}

function stroke(slot: Slot, t: number, powerW: number, paceS500 = base.splitS500): StrokeEvent {
  return { slot, t, strokeCount: 0, driveTimeS: 0.9, recoveryTimeS: 1.8, powerW, paceS500, instRate: 22 };
}

/** Ticks every 100 ms; every `every` ms each slot rows the stroke make(slot, t) gives. */
function play(r: RoundType, slots: Slot[], to: number, every: number, make: (slot: Slot, t: number) => StrokeEvent | null) {
  for (let t = 0; t <= to; t += 100) {
    if (t % every === 0) for (const s of slots) {
      const e = make(s, t);
      if (e) r.onStroke(e);
    }
    r.onTick(t);
  }
}

describe('quick games in the event list', () => {
  it('are listed, about a minute long, and in the quick pack', () => {
    for (const id of QUICK) {
      const e = objective(id)!;
      expect(e.pack).toBe('quick');
      expect(e.minPlayers).toBe(1);
      expect(createRound(id).durationS).toBe(60);
      expect(createRound(id, 'short').durationS).toBe(45);
    }
  });

  it('Arcade Night plays to the podium with 1, 4 and 8 bots and every quick game scores points', () => {
    for (const n of [1, 4, 8]) {
      const bots = (['steady', 'beginner', 'showoff', 'steady', 'beginner', 'showoff', 'steady', 'beginner'] as const).slice(0, n);
      const { game } = simulateGame({ seed: 50 + n, bots: [...bots], settings: { order: 'arcadeNight' }, fast: true });
      expect(game.phase).toBe('podium');
      const played = game.history.map((h) => h.roundId);
      for (const id of QUICK) expect(played, `${id} with ${n}`).toContain(id);
      for (const h of game.history) for (let s = 1; s <= n; s++) expect(h.result.perSlot[s]).toBeDefined();
      // Every quick game gives points to someone (they count on the leaderboard).
      for (const h of game.history.filter((x) => QUICK.includes(x.roundId))) {
        expect(Math.max(...Object.values(h.result.perSlot).map((p) => p.points)), h.roundId).toBeGreaterThan(100);
      }
    }
  });

  it('a random mix never plays two quick games in a row when there is a choice', () => {
    const pool = OBJECTIVES.map((o) => o.id);
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planRandom({ minutes: 20, length: 'normal', pool, players: [1, 2, 3, 4] as Slot[], sleighEvery: 0, rng: seededRng(seed) });
      const ids = plan.filter((i) => i.kind === 'objective').map((i) => (i as { id: string }).id);
      for (let i = 1; i < ids.length; i++) expect(QUICK.includes(ids[i]) && QUICK.includes(ids[i - 1]), ids.join(',')).toBe(false);
    }
  });

  it('Arcade Night has all three quick games', () => {
    for (const id of QUICK) expect(READY_SESSIONS.arcadeNight).toContain(id);
  });
});

describe('Reindeer Derby', () => {
  it('sleigh speed: your warm-up speed is 1, 10% faster boat speed is a 30% faster sleigh', () => {
    expect(sleighSpeed(120, 120)).toBe(1);
    expect(sleighSpeed(120 / 1.1, 120)).toBeCloseTo(1.3, 5);
    expect(sleighSpeed(300, 120)).toBe(0.2);
  });

  it('places: finishers by time first, then by distance; ties share a place', () => {
    const p = derbyPlaces([
      { slot: 1, dist: 50, finishedAt: null },
      { slot: 2, dist: 69, finishedAt: 5000 },
      { slot: 3, dist: 69, finishedAt: 4000 },
      { slot: 4, dist: 50, finishedAt: null },
    ]);
    expect(p).toEqual({ 3: 1, 2: 2, 1: 3, 4: 3 });
  });

  it('the rower faster than their own warm-up wins, whatever their raw speed', () => {
    const r = createReindeerDerby();
    const c = ctx([1, 2], 60);
    c.baselines[2] = { ...base, powerW: 400 }; // a much stronger rower
    r.start(c);
    // Slot 1 rows 5% faster than their warm-up (boat speed ~ power^1/3); slot 2 at their (strong) warm-up.
    play(r, [1, 2], 60000, 2500, (s, t) => stroke(s, t, s === 1 ? base.powerW * 1.05 ** 3 : 400));
    const res = r.result().perSlot;
    expect(res[1].points).toBeGreaterThan(res[2].points);
    expect(res[1].hit).toBe(true);
    expect(res[1].points).toBeLessThanOrEqual(1000);
    expect(r.visual!()!.kind).toBe('derby');
  });

  it('rowing alone: beat Rudolph for the full 1000', () => {
    const r = createReindeerDerby();
    r.start(ctx([1], 60));
    play(r, [1], 60000, 2500, (s, t) => stroke(s, t, base.powerW * 1.08 ** 3));
    const res = r.result().perSlot[1];
    expect(res.points).toBe(1000);
    expect(res.hit).toBe(true);
  });
});

describe('Snowball Throw', () => {
  it('rings: bullseye within ±5% on Normal, then 25 / 10 / miss', () => {
    const b = bullPct(1);
    expect(b).toBe(5);
    expect(ringFor(4, b)).toBe(0);
    expect(ringFor(-9, b)).toBe(1);
    expect(ringFor(15, b)).toBe(2);
    expect(ringFor(-30, b)).toBe(3);
  });

  it('pulling exactly the call every stroke is all bullseyes: 1000 points', () => {
    const r = createSnowballThrow();
    r.start(ctx([1, 2], 60));
    // Slot 1 follows the call exactly; slot 2 always pulls 40% too hard.
    play(r, [1, 2], 60000, 2700, (s, t) => {
      const lvl = (r.intent(s).pressure ?? 1) * base.powerW;
      return stroke(s, t, s === 1 ? lvl : lvl * 1.4);
    });
    const res = r.result().perSlot;
    expect(res[1].points).toBe(1000);
    expect(res[2].points).toBeLessThan(200);
    const v = r.visual!();
    expect(v?.kind).toBe('throw');
    if (v?.kind === 'throw') expect(v.throws.filter((x) => x.slot === 2).every((x) => x.y > 0)).toBe(true); // too hard lands high
  });
});

describe('Elf Cookie Dash', () => {
  it('height from power: under 85% low, over 115% high', () => {
    expect(heightFor(0.7)).toBe(0);
    expect(heightFor(1)).toBe(1);
    expect(heightFor(1.2)).toBe(2);
  });

  it('cookies never come at the same height three times in a row; coal never on the cookie', () => {
    const items = cookiePlan(0, 60, 1, seededRng(3));
    expect(items.length).toBeGreaterThan(14);
    for (let i = 2; i < items.length; i++) expect(items[i].cookie === items[i - 1].cookie && items[i].cookie === items[i - 2].cookie).toBe(false);
    for (const it of items) expect(it.coal).not.toBe(it.cookie);
  });

  it('an elf at the right height eats every cookie (1000); one on the ground only some', () => {
    const r = createCookieDash();
    r.start(ctx([1, 2], 60));
    const powerFor = [0.7, 1, 1.32].map((p) => p * base.powerW);
    // Slot 1 always goes to the height of the next cookie on screen; slot 2 stays on the ground.
    const nextCookie = () => {
      const v = r.visual!();
      if (v?.kind !== 'cookies') return 1;
      const ahead = v.items.filter((i) => !i.coal && i.x > 0).sort((a, b) => a.x - b.x);
      return ahead[0]?.h ?? 1;
    };
    play(r, [1, 2], 60000, 500, (s, t) => (s === 1 ? stroke(1, t, powerFor[nextCookie()]) : stroke(2, t, 60)));
    const res = r.result().perSlot;
    expect(res[1].points).toBe(1000);
    expect(res[2].points).toBeLessThan(600);
  });
});

describe('quick games: personal target splits', () => {
  it('Snowball Throw shows your own target split for the call, from your warm-up power', () => {
    const r = createSnowballThrow();
    const c = ctx([1], 60);
    r.start(c);
    r.onTick(0);
    const g = r.liveView(1).gauge!;
    expect(g.kind).toBe('split');
    // The first call is Normal: your warm-up power as a split.
    expect(g.target).toBeCloseTo(splitFromWatts(base.powerW), 5);
    expect(g.label).toContain(splitLabel(splitFromWatts(base.powerW)));
  });

  it('no warm-up: the first 3 strokes of the event set your normal, then throws count', () => {
    const r = createSnowballThrow();
    const c = ctx([1], 60);
    c.baselines[1] = { ...base, measured: false };
    r.start(c);
    r.onTick(0);
    expect(r.liveView(1).gauge!.label).toBe(t.quick.finding);
    for (let i = 0; i < 6; i++) r.onStroke(stroke(1, 1000 + i * 2700, 250));
    r.onTick(17000);
    const res = r.result().perSlot[1];
    expect(res.strokes).toBe(4);     // the first 2 only measure, from the 3rd on they are throws
    expect(res.points).toBe(1000);   // 250 W is this rower's normal, and the call is Normal
    expect(r.liveView(1).gauge!.target).toBeCloseTo(splitFromWatts(250 * (r.intent(1).pressure ?? 1)), 5);
  });

  it('Elf Cookie Dash: LOW is "slower than" your split, so any easier split is on target', () => {
    const r = createCookieDash();
    r.start(ctx([1], 60));
    let low = false;
    for (let t = 0; t < 60000 && !low; t += 500) {
      r.onTick(t);
      r.onStroke(stroke(1, t, 40)); // very easy
      const g = r.liveView(1).gauge!;
      if (g.atMost) {
        low = true;
        expect(g.target).toBeCloseTo(splitFromWatts(base.powerW * 0.85), 5);
        expect(tunerHint(g).cls).toBe('on');
      }
    }
    expect(low).toBe(true);
  });

  it('Reindeer Derby: "Beat" split is 5% faster boat speed than your warm-up', () => {
    const r = createReindeerDerby();
    r.start(ctx([1], 60));
    r.onTick(0);
    const g = r.liveView(1).gauge!;
    expect(g.target).toBeCloseTo(splitFromWatts(base.powerW) / 1.05, 5);
    expect(g.label).toBe(t.quick.beat(splitLabel(g.target)));
  });
});
