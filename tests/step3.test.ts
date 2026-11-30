// Step 3: Tug of War, King of the Hill, Power Ten Pairs, Snowball Sleigh and Pause Drill.
import { describe, expect, it } from 'vitest';
import { seededRng } from '../src/game/rng';
import { simulateGame } from '../src/game/simulate';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { OBJECTIVES, createRound } from '../src/game/rounds';
import { assignGroups, type PlanItem } from '../src/game/session';
import { createTugOfWar, ropePos, tugSides } from '../src/game/rounds/tugOfWar';
import { createKingOfTheHill, crownHolder } from '../src/game/rounds/kingOfTheHill';
import { createPowerTenPairs } from '../src/game/rounds/powerTenPairs';
import { createSnowballSleigh } from '../src/game/rounds/snowballSleigh';
import { beatWindowS, createPauseDrill } from '../src/game/rounds/pauseDrill';
import { SimulatedErgAdapter } from '../src/erg/simulated';
import type { Slot, StrokeEvent } from '../src/erg/types';
import type { Effect, RoundContext, RoundType } from '../src/game/types';

const base = { ...DEFAULT_BASELINE, measured: true }; // 160 W

function ctx(slots: Slot[], durationS: number, extra: Partial<RoundContext> = {}, effects: Effect[] = []): RoundContext {
  const baselines: Record<number, typeof base> = {};
  for (const s of slots) baselines[s] = { ...base };
  return {
    slots, baselines, tolerance: 1, closeBand: 1.5, durationS, timeScale: 1, startMs: 0,
    rng: seededRng(4), emit: (e) => effects.push(e), ...extra,
  };
}

function stroke(slot: Slot, t: number, rate: number, powerW = 160, extra: Partial<StrokeEvent> = {}): StrokeEvent {
  const cycle = 60 / rate;
  return { slot, t, strokeCount: 0, driveTimeS: cycle / 3, recoveryTimeS: (cycle * 2) / 3, powerW, paceS500: 130, instRate: rate, ...extra };
}

/** Everyone rows: each slot's stroke comes from make(slot, t). The round ticks every 100 ms. */
function rowAll(r: RoundType, slots: Slot[], from: number, to: number, every: number, make: (slot: Slot, t: number) => StrokeEvent | null) {
  for (let t = from; t < to; t += 100) {
    r.onTick(t);
    if ((t - from) % every === 0) for (const s of slots) {
      const e = make(s, t);
      if (e) r.onStroke(e);
    }
  }
}

describe('all step 3 objectives', () => {
  const ids = ['tugOfWar', 'kingOfTheHill', 'powerTenPairs', 'snowballSleigh', 'pauseDrill'];

  it('are in the objective list with labels and sensible lengths', () => {
    for (const id of ids) {
      expect(OBJECTIVES.find((o) => o.id === id), id).toBeTruthy();
      const r = createRound(id);
      expect(r.name.length).toBeGreaterThan(3);
      expect(r.durationS).toBeGreaterThanOrEqual(30);
      expect(r.durationS).toBeLessThanOrEqual(75);
    }
  });

  it('each one plays to the podium in a whole game with 4 bots, and with 5', () => {
    for (const n of [4, 5]) {
      const bots = (['steady', 'beginner', 'showoff', 'steady', 'beginner'] as const).slice(0, n);
      const { game } = simulateGame({ seed: 30 + n, bots: [...bots], settings: { order: 'headToHead' }, fast: true });
      expect(game.phase).toBe('podium');
      const played = game.history.map((h) => h.roundId);
      for (const id of ids) expect(played, `${id} with ${n}`).toContain(id);
      for (const h of game.history) for (let s = 1; s <= n; s++) expect(h.result.perSlot[s]).toBeDefined();
    }
  });
});

describe('Tug of War', () => {
  it('two sides from the planner, uneven for an odd number; every other player without a plan', () => {
    const items: PlanItem[] = [{ kind: 'objective', id: 'tugOfWar', leaderboard: true }];
    const [it5] = assignGroups(items, [1, 2, 3, 4, 5], seededRng(2)) as { groups?: Slot[][] }[];
    expect(it5.groups!.map((g) => g.length).sort()).toEqual([2, 3]);
    expect(it5.groups!.flat().sort()).toEqual([1, 2, 3, 4, 5]);
    expect(tugSides([1, 2, 3, 4])).toEqual([[1, 3], [2, 4]]);
  });

  it('the rope moves towards the side that follows the call better', () => {
    expect(ropePos(0, 0)).toBe(0);
    expect(ropePos(10, 2)).toBeLessThan(-0.8);
    expect(ropePos(2, 3)).toBeGreaterThan(0);
  });

  it('following the call wins, pulling harder at the wrong rate does not; a 2 v 1 is fair (averages)', () => {
    const r = createTugOfWar();
    r.start(ctx([1, 2, 3], 45, { groups: [[1, 2], [3]] }));
    const target = Number(r.call().match(/\d+/)![0]);
    // Side A: two rowers at the right rate and normal power. Side B: one rower, very strong but at the wrong rate.
    rowAll(r, [1, 2, 3], 0, 14000, 2500, (s, t) => (s === 3 ? stroke(3, t, target + 6, 400) : stroke(s, t, target, 170)));
    const v = r.visual!();
    expect(v?.kind === 'tug' && v.pos).toBeLessThan(-0.5);
    const res = r.result();
    expect(res.perSlot[1].hit).toBe(true);
    expect(res.perSlot[3].hit).toBe(false);
    expect(res.perSlot[1].points).toBeGreaterThan(res.perSlot[3].points + 500);
    expect(res.groups!.find((g) => g.won)!.members).toEqual([1, 2]);
  });
});

describe('King of the Hill', () => {
  it('the crown goes to the closest rate, stays on a tie, and nobody wears it when everyone is far off', () => {
    expect(crownHolder([{ slot: 1, rate: 22 }, { slot: 2, rate: 23 }], 22, 2.5, null)).toBe(1);
    expect(crownHolder([{ slot: 1, rate: 21 }, { slot: 2, rate: 23 }], 22, 2.5, 2)).toBe(2);
    expect(crownHolder([{ slot: 1, rate: 30 }], 22, 2.5, 1)).toBeNull();
  });

  it('the rower who follows each new call wears the crown longest and wins', () => {
    const effects: Effect[] = [];
    const r = createKingOfTheHill();
    r.start(ctx([1, 2], 45, {}, effects));
    rowAll(r, [1, 2], 0, 45000, 2500, (s, t) => {
      r.onTick(t);
      const target = Number(r.call().match(/\d+/)![0]);
      return stroke(s, t, s === 1 ? target : 20, 160);
    });
    expect(r.liveView(1).badge).toBeTruthy();
    const res = r.result();
    expect(res.perSlot[1].hit).toBe(true);
    expect(res.perSlot[1].points).toBeGreaterThan(res.perSlot[2].points);
    expect(effects.filter((e) => e.kind === 'voice').length).toBeGreaterThanOrEqual(3); // the call changes
  });
});

describe('Power Ten Pairs', () => {
  it('counts 10 strokes after the call; strong ones are 115% of your own power; ends when all are done', () => {
    const r = createPowerTenPairs();
    r.start(ctx([1, 2], r.durationS));
    // Settle (8 s): strokes here do not count.
    rowAll(r, [1, 2], 0, 8000, 2500, (s, t) => stroke(s, t, 24, 300));
    expect(r.liveView(1).points).toBe(0);
    r.onTick(8000);
    expect(r.call()).toBe('POWER TEN!');
    // Slot 1 pulls hard (200 W = 125%), slot 2 only 170 W (106%).
    rowAll(r, [1, 2], 8000, 30000, 2000, (s, t) => stroke(s, t, 28, s === 1 ? 200 : 170));
    expect(r.done!()).toBe(true);
    const res = r.result();
    expect(res.perSlot[1].points).toBe(1000);
    expect(res.perSlot[2].hit).toBe(false);
    expect(r.liveView(1).big).toEqual({ kind: 'text', text: '✓ done', sub: undefined });
  });
});

describe('Snowball Sleigh', () => {
  it('each block asks a bit more power; a crew on target delivers the snowball', () => {
    const effects: Effect[] = [];
    const r = createSnowballSleigh();
    r.start(ctx([1, 2], r.durationS, {}, effects));
    expect(r.call()).toContain('100%');
    // 120% of normal power at rate 24: on target in every block.
    rowAll(r, [1, 2], 0, r.durationS * 1000, 2500, (s, t) => stroke(s, t, 24, 192));
    expect(r.call()).toContain('115%');
    const v = r.visual!();
    expect(v?.kind === 'snowball' && v.progress).toBe(1);
    const res = r.result();
    expect(res.perSlot[1].points).toBe(1000);
    expect(effects.some((e) => e.kind === 'voice' && e.text.includes('sleigh'))).toBe(true);
  });

  it('at 105% power the last two blocks miss, and at the wrong rate nothing counts', () => {
    const r = createSnowballSleigh();
    r.start(ctx([1], r.durationS));
    rowAll(r, [1], 0, r.durationS * 1000, 2500, (s, t) => stroke(s, t, 24, 168));
    expect(r.result().perSlot[1].hitShare).toBeCloseTo(0.5, 1);
    const w = createSnowballSleigh();
    w.start(ctx([1], w.durationS));
    rowAll(w, [1], 0, w.durationS * 1000, 2500, (s, t) => stroke(s, t, 30, 250));
    expect(w.result().perSlot[1].hitShare).toBe(0);
  });
});

describe('Pause Drill', () => {
  it('catch window: Easy 0.75 s, Normal 0.5 s, Hard 0.375 s', () => {
    expect([2, 1, 0.5].map(beatWindowS)).toEqual([0.75, 0.5, 0.375]);
  });

  it('catching on the beep scores; a crew all on the beat gets the together bonus', () => {
    const r = createPauseDrill();
    r.start(ctx([1, 2, 3], 45));
    const beats: number[] = [];
    for (let b = 4000; b <= 44000; b += 3750) beats.push(b);
    // Slots 1 and 2 catch 0.1 s after each beat; slot 3 is always 1 s late.
    for (let t = 0; t < 45000; t += 50) {
      r.onTick(t);
      for (const b of beats) {
        if (t === Math.round((b + 100) / 50) * 50) { r.onStroke(stroke(1, t, 16)); r.onStroke(stroke(2, t, 16)); }
        if (t === b + 1000) r.onStroke(stroke(3, t, 16));
      }
    }
    const res = r.result();
    expect(res.perSlot[1].hitShare).toBe(1);
    expect(res.perSlot[3].hitShare).toBe(0);
    expect(res.perSlot[1].points).toBe(700); // no together beats: slot 3 is always late
    expect(r.liveView(3).big).toMatchObject({ kind: 'text', text: 'Late' });
  });

  it('the PM5 catch time is used when it is known', () => {
    const r = createPauseDrill();
    r.start(ctx([1, 2], 45));
    for (let t = 0; t < 45000; t += 50) {
      r.onTick(t);
      if ((t - 4000) % 3750 === 0 && t >= 4000) {
        // The stroke message arrives at the end of the drive (0.8 s later), with the catch time inside.
        r.onStroke(stroke(1, t + 800, 16, 160, { catchT: t }));
        r.onStroke(stroke(2, t + 800, 16, 160, { catchT: t }));
      }
    }
    const res = r.result();
    expect(res.perSlot[1].points).toBe(1000);
  });

  it('bots told about a beat catch close to it', () => {
    const bot = new SimulatedErgAdapter(1, 'steady', seededRng(3));
    const catches: number[] = [];
    bot.onStroke((e) => catches.push(e.t));
    void bot.connect();
    bot.setIntent({ targetRate: 16, beat: { firstMs: 4000, periodMs: 3750 } }, 0);
    for (let t = 0; t <= 40000; t += 100) bot.step(t);
    const late = catches.filter((c) => c > 8000);
    expect(late.length).toBeGreaterThan(5);
    for (const c of late) expect(Math.abs(((c - 4000) % 3750 + 3750) % 3750 > 1875 ? ((c - 4000) % 3750) - 3750 : (c - 4000) % 3750)).toBeLessThan(400);
  });
});

describe('Pause Drill after a pause', () => {
  it('bots get the beat on the real clock, moved by the paused time', async () => {
    const { GameMachine } = await import('../src/game/machine');
    const g = new GameMachine({ settings: { warmup: false, order: 'mine', myItems: ['pauseDrill'] } });
    g.setSlot(1, { mode: 'bot' });
    g.setSlot(2, { mode: 'bot' });
    for (const s of [1, 2] as Slot[]) { g.slotInfo(s).joined = true; }
    let now = 0;
    g.tick(now);
    g.press('space'); g.press('space'); g.press('space');
    while (g.phase !== 'live' && now < 60000) g.tick((now += 100));
    const before = g.intent(1).beat!.firstMs;
    g.press('pause');
    g.tick((now += 5000));
    g.press('pause');
    g.tick((now += 100));
    expect(g.intent(1).beat!.firstMs - before).toBeGreaterThanOrEqual(4900);
  });
});
