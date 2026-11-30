// Step 4: Micro Mayhem and its micro-games.
import { describe, expect, it } from 'vitest';
import { seededRng } from '../src/game/rng';
import { simulateGame } from '../src/game/simulate';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { OBJECTIVES, createRound } from '../src/game/rounds';
import { judgeMicro, MICRO_POOL, MICROS, TREE, type MicroId, type MicroJudgeInput } from '../src/game/micro';
import { createMicroMayhem, microOrder } from '../src/game/rounds/microMayhem';
import { t } from '../src/i18n';
import { PARTICIPATION_MIN } from '../src/game/scoring';
import type { Slot, StrokeEvent } from '../src/erg/types';
import type { Effect, RoundContext } from '../src/game/types';

// Normal stroke: rate 20, drive 1.0 s, recovery 2.0 s, 160 W, 1.4 m drive, 10 m a stroke, 180 lbf peak.
const base = { ...DEFAULT_BASELINE, measured: true };

function stroke(t: number, rate: number, extra: Partial<StrokeEvent> = {}, slot: Slot = 1): StrokeEvent {
  const cycle = 60 / rate;
  return {
    slot, t, strokeCount: 0, driveTimeS: cycle / 3, recoveryTimeS: (cycle * 2) / 3, powerW: 160, paceS500: 130, instRate: rate,
    driveLengthM: 1.4, strokeDistanceM: (10 * 20) / rate, peakForceLbf: 180, ...extra,
  };
}

/** A stroke that does micro-game `id` well (i = which stroke of it, rate = the rate at the call). */
function good(id: MicroId, i: number, rate: number, t = 0, slot: Slot = 1): StrokeEvent {
  switch (id) {
    case 'long': return stroke(t, rate - 2, { driveLengthM: 1.52 }, slot);
    case 'slide': return stroke(t, 18, { driveTimeS: 1.0, recoveryTimeS: 2.6 }, slot);
    case 'quick': return { ...stroke(t, rate, { powerW: 170 }, slot), driveTimeS: 0.8, recoveryTimeS: 60 / rate - 0.8 };
    case 'punch': return stroke(t, rate, { peakForceLbf: 250 }, slot);
    case 'light': return stroke(t, rate, { powerW: 80 }, slot);
    case 'full': return stroke(t, rate, { powerW: 190 }, slot);
    case 'upTwo': return stroke(t, rate + 2, {}, slot);
    case 'downTwo': return stroke(t, rate - 2, {}, slot);
    case 'glide': return stroke(t, rate, { strokeDistanceM: ((10 * 20) / rate) * 1.1 }, slot);
    case 'pause': return stroke(t, 20, { driveTimeS: 1.0, recoveryTimeS: 4.0 }, slot);
    case 'twins': return stroke(t, rate, {}, slot);
    case 'snowball': return stroke(t, rate, { powerW: 160 + 20 * i }, slot);
    case 'tree': return stroke(t, TREE[i], {}, slot);
  }
}

const judge = (id: MicroId, strokes: StrokeEvent[], tolerance = 1, rateAtCall = 20) =>
  judgeMicro(MICROS[id], { strokes, base, rateAtCall, tolerance } as MicroJudgeInput);
const many = (id: MicroId, n = MICROS[id].strokes) => Array.from({ length: n }, (_, i) => good(id, i, 20));

describe('micro-games', () => {
  it('every one passes when done well, and fails when you just keep rowing normally', () => {
    for (const id of [...MICRO_POOL, 'tree'] as MicroId[]) {
      expect(judge(id, many(id)), `${id} done well`).toBe('pass');
      if (id === 'twins' || id === 'tree') continue; // normal strokes ARE three twins; the tree starts at 20
      const normal = Array.from({ length: MICROS[id].strokes }, () => stroke(0, 20));
      expect(judge(id, normal), `${id} normal rowing`).toBe('fail');
    }
  });

  it('stays pending until it can be decided; one miss is allowed on Normal but not on Hard', () => {
    expect(judge('long', [good('long', 0, 20)])).toBe('pending');
    const oneMiss = [stroke(0, 20), good('long', 1, 20), good('long', 2, 20)];
    expect(judge('long', oneMiss, 1)).toBe('pass');
    expect(judge('long', oneMiss, 0.5)).toBe('fail');
    // Two misses out of three: failed after the second, without waiting for the third.
    expect(judge('long', [stroke(0, 20), stroke(0, 20)], 1)).toBe('fail');
  });

  it('Twins and Snowball are judged on the strokes together', () => {
    expect(judge('twins', [stroke(0, 20, { powerW: 150 }), stroke(0, 20), stroke(0, 20, { powerW: 175 })])).toBe('fail');
    expect(judge('snowball', many('snowball').slice(0, 3))).toBe('pending');
    const flat = [160, 180, 180, 200].map((p) => stroke(0, 20, { powerW: p }));
    expect(judge('snowball', flat)).toBe('fail');
  });

  it('Glide is fair at any rate: the normal distance shrinks as the rate goes up', () => {
    expect(judge('glide', [0, 1, 2].map((i) => good('glide', i, 26)), 1, 26)).toBe('pass');
    expect(judge('glide', [0, 1, 2].map(() => stroke(0, 26)), 1, 26)).toBe('fail');
  });

  it('the order never repeats a micro-game twice in a row and uses the whole pool', () => {
    const o = microOrder(30, seededRng(9));
    for (let i = 1; i < o.length; i++) expect(o[i]).not.toBe(o[i - 1]);
    expect(new Set(o.slice(0, MICRO_POOL.length)).size).toBe(MICRO_POOL.length);
    expect(o).not.toContain('tree');
  });
});

const WORD_TO_ID = Object.fromEntries(Object.entries(t.microMayhem.words).map(([id, w]) => [w, id as MicroId]));

function ctx(slots: Slot[], durationS: number, effects: Effect[] = [], tolerance = 1): RoundContext {
  const baselines: Record<number, typeof base> = {};
  for (const s of slots) baselines[s] = { ...base };
  return { slots, baselines, tolerance, closeBand: 1.5, durationS, timeScale: 1, startMs: 0, rng: seededRng(5), emit: (e) => effects.push(e) };
}

/** Play a whole round: each slot does `play(slot, id, i)` (true = a good stroke) every 2.5 s. */
function playRound(slots: Slot[], durationS: number, play: (slot: Slot, id: MicroId | undefined, i: number) => boolean) {
  const effects: Effect[] = [];
  const r = createMicroMayhem();
  r.start(ctx(slots, durationS, effects));
  const seen: MicroId[] = [];
  let word = '';
  let i = 0;
  let endedAt = durationS * 1000;
  // Like the round: the rate at the call is the last stroke's (kept from before a pause or slow slide).
  const lastRate: Record<number, number> = {};
  const callRate: Record<number, number> = {};
  const rateOfE = (e: StrokeEvent) => Math.round(60 / (e.driveTimeS + e.recoveryTimeS));
  for (let now = 0; now < durationS * 1000; now += 100) {
    r.onTick(now);
    if (r.done!()) { endedAt = now; break; }
    const id = WORD_TO_ID[r.call()];
    if (id && r.call() !== word) {
      const prev = seen[seen.length - 1];
      word = r.call();
      seen.push(id);
      i = 0;
      if (prev !== 'pause' && prev !== 'slide') for (const s of slots) callRate[s] = lastRate[s] ?? 20;
    }
    if (now % 2500 === 0) {
      for (const s of slots) {
        const e = id && play(s, id, i) ? good(id, i, callRate[s] ?? 20, now, s) : stroke(now, 20, { powerW: i % 2 ? 155 : 130 }, s);
        lastRate[s] = rateOfE(e);
        r.onStroke(e);
      }
      if (id) i++;
    }
  }
  return { r, seen, effects, endedAt };
}

describe('review fixes', () => {
  it('a stroke without PM5 stroke times uses the decoder rate, and cannot pass Quick or Slide by accident', () => {
    const noTimes = (rate: number) => ({ ...stroke(0, rate, { powerW: 200 }), driveTimeS: 0, recoveryTimeS: 0 });
    expect(judge('upTwo', [noTimes(22)])).toBe('pass');
    expect(judge('quick', [noTimes(20), noTimes(20)])).toBe('fail');
    expect(judge('slide', [noTimes(18), noTimes(18)])).toBe('fail');
    // The next micro-game's rate at the call is the decoder's rate, not Infinity.
    const r = createMicroMayhem();
    r.start(ctx([1], 75));
    r.onStroke({ ...noTimes(23), t: 1500 });
    r.onTick(2000);
    expect(r.intent(1).targetRate ?? 0).toBeLessThan(40);
  });

  it('bots on the boss aim at the rate being scored now', () => {
    for (let done = 0; done < TREE.length; done++) expect(MICROS.tree.intent(20, done).targetRate).toBe(TREE[done]);
    const followed = TREE.map((rate, i) => stroke(i * 3000, MICROS.tree.intent(20, i).targetRate!));
    expect(judge('tree', followed)).toBe('pass');
  });
});

describe('Micro Mayhem round', () => {
  it('is in the objective list as a solo party round for 1 or more players', () => {
    const o = OBJECTIVES.find((x) => x.id === 'microMayhem')!;
    expect(o).toMatchObject({ mode: 'solo', party: true, minPlayers: 1 });
    expect(createRound('microMayhem', 'short').durationS).toBe(60);
    expect(createRound('microMayhem').durationS).toBe(75);
  });

  it('plays several micro-games, each a bit faster, then the boss; a perfect rower scores 1000', () => {
    const { r, seen, endedAt, effects } = playRound([1], 75, () => true);
    expect(seen.length).toBeGreaterThanOrEqual(4);
    expect(seen[seen.length - 1]).toBe('tree');
    expect(seen.filter((x) => x === 'tree')).toHaveLength(1);
    expect(endedAt).toBeLessThanOrEqual(75000);
    const res = r.result().perSlot[1];
    expect(res.points).toBe(1000);
    expect(res.hitShare).toBe(1);
    expect(res.note).toContain('boss');
    expect(effects.some((e) => e.kind === 'voice' && e.text.includes(t.microMayhem.speedUp))).toBe(true);
  });

  it('missing every one scores only the points for taking part, melts the snowflakes and still shows the result', () => {
    const { r } = playRound([1], 60, () => false);
    const res = r.result().perSlot[1];
    expect(res.points).toBe(PARTICIPATION_MIN);
    expect(res.hitShare).toBe(0);
    expect(res.hit).toBe(false);
    expect(r.liveView(1).badge).toBe(t.microMayhem.melted);
  });

  it('the first to pass gets a bonus, the team micro gives everyone presents when all pass', () => {
    // Player 1 is perfect; player 2 passes everything but is always a stroke behind (fewer first bonuses).
    const all = playRound([1, 2], 75, () => true);
    const p1 = all.r.result().perSlot[1].points;
    const p2 = all.r.result().perSlot[2].points;
    expect(p1).toBeGreaterThan(500);
    expect(p2).toBeGreaterThan(500);
    expect(all.effects.some((e) => e.kind === 'voice' && e.text === t.microMayhem.teamWin)).toBe(true);
    // When player 2 never passes, player 1 still passes but there are no team presents.
    const solo = playRound([1, 2], 75, (s) => s === 1);
    expect(solo.effects.some((e) => e.kind === 'voice' && e.text === t.microMayhem.teamWin)).toBe(false);
    expect(solo.r.result().perSlot[1].points).toBeGreaterThan(solo.r.result().perSlot[2].points);
    expect(solo.r.result().perSlot[2].points).toBe(PARTICIPATION_MIN);
  });

  it('lanes show stroke dots while going, then ✓ or ✗; the screen shows the hint and a burning fuse', () => {
    const r = createMicroMayhem();
    r.start(ctx([1], 75));
    r.onStroke(stroke(1000, 20));
    expect(r.call()).toBe(t.microMayhem.ready);
    r.onTick(2000);
    const id = WORD_TO_ID[r.call()];
    expect(id).toBeTruthy();
    const v1 = r.visual!() as { kind: string; fuse: number; hint: string };
    expect(v1.kind).toBe('micro');
    expect(v1.hint).toBe(t.microMayhem.hints[id]);
    r.onTick(5000);
    expect((r.visual!() as { fuse: number }).fuse).toBeLessThan(v1.fuse);
    // A stroke inside the grace time after the word does not count.
    r.onStroke(good(id, 0, 20, 2300));
    expect(r.liveView(1).big).toMatchObject({ kind: 'text', text: '○'.repeat(MICROS[id].strokes) });
    for (let i = 0; i < MICROS[id].strokes; i++) r.onStroke(good(id, i, 20, 5000 + i * 2500));
    expect(r.liveView(1).big).toMatchObject({ kind: 'text', text: '✓' });
    expect(r.call()).toBe(t.microMayhem.passedSolo);
  });

  it('bots follow the micro-games: a whole game with 3 bots reaches the podium and scores', () => {
    const { game } = simulateGame({ seed: 41, bots: ['steady', 'beginner', 'showoff'], settings: { order: 'mine', myItems: ['microMayhem'], warmup: true } });
    expect(game.phase).toBe('podium');
    const h = game.history.find((x) => x.roundId === 'microMayhem')!;
    expect(h).toBeTruthy();
    // The steady bot follows calls well: it should pass a good share.
    expect(h.result.perSlot[1].hitShare).toBeGreaterThan(0.3);
    for (const s of [1, 2, 3]) expect(h.result.perSlot[s].points).toBeLessThanOrEqual(1000);
  });

  it('a short fast round still works (no boss when there is no time for it)', () => {
    const { r, seen } = playRound([1], 27, () => true);
    expect(seen.length).toBeGreaterThanOrEqual(1);
    expect(seen).not.toContain('tree');
    expect(r.result().perSlot[1].points).toBe(1000);
  });
});
