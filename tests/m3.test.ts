// Milestone 3: session builder, baselines, the new objectives, team/pair scoring, warm-up and SWAP.
import { describe, expect, it } from 'vitest';
import { computeBaseline, DEFAULT_BASELINE, median, personKey, personNames } from '../src/game/baseline';
import { GameMachine } from '../src/game/machine';
import { seededRng } from '../src/game/rng';
import { createRound, objective, OBJECTIVES } from '../src/game/rounds';
import { freezePlan } from '../src/game/rounds/freeze';
import { ghostPlan } from '../src/game/rounds/ghostRhythm';
import {
  freezePlacePoints, freezeThresholdW, groupScores, PAIR_WIN_BONUS, sniperPoints, steadyPoints,
} from '../src/game/scoring';
import { assignGroups, planFixed, planRandom, planSeconds, READY_SESSIONS, type PlanItem } from '../src/game/session';
import { simulateGame } from '../src/game/simulate';
import { tunerHint } from '../src/game/gauge';
import { SimulatedErgAdapter } from '../src/erg/simulated';
import type { Slot, StrokeEvent } from '../src/erg/types';
import type { Effect, RoundContext } from '../src/game/types';

const ALL = OBJECTIVES.map((o) => o.id);
const FOUR: Slot[] = [1, 2, 3, 4];
const objectivesOf = (p: PlanItem[]) => p.filter((i): i is Extract<PlanItem, { kind: 'objective' }> => i.kind === 'objective');

function stroke(slot: Slot, t: number, o: Partial<StrokeEvent> = {}): StrokeEvent {
  const rate = o.instRate ?? 20;
  return { slot, t, strokeCount: 1, driveTimeS: 0.9, recoveryTimeS: 60 / rate - 0.9, powerW: 150, paceS500: 130, instRate: rate, ...o };
}

function ctxFor(slots: Slot[], over: Partial<RoundContext> = {}): RoundContext & { effects: Effect[] } {
  const effects: Effect[] = [];
  return {
    slots, baselines: Object.fromEntries(slots.map((s) => [s, { ...DEFAULT_BASELINE }])),
    tolerance: 1, closeBand: 1.5, durationS: 60, timeScale: 1, startMs: 0, rng: seededRng(1),
    emit: (e) => effects.push(e), effects, ...over,
  };
}

describe('session builder', () => {
  it('a random 10-minute session fills about 10 minutes and follows the pacing rules', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const plan = planRandom({ minutes: 10, length: 'normal', pool: ALL, players: FOUR, sleighEvery: 3, rng: seededRng(seed) });
      const secs = planSeconds(plan, 'normal', 10);
      expect(secs).toBeGreaterThan(8.25 * 60);
      expect(secs).toBeLessThan(10.6 * 60);
      const objs = objectivesOf(plan);
      expect(objs.length).toBeGreaterThanOrEqual(5);
      for (let i = 1; i < objs.length; i++) expect(objs[i].id).not.toBe(objs[i - 1].id); // never twice in a row
      const modes = objs.map((o) => objective(o.id)!.mode);
      expect(modes).toContain('team');
      expect(modes).toContain('versus');
      // Sleigh breaks: after every 3 objectives, never first or last.
      expect(plan[0].kind).toBe('objective');
      expect(plan[plan.length - 1].kind).toBe('objective');
      expect(plan.some((i) => i.kind === 'sleigh')).toBe(true);
      // Short games show the leaderboard only every second objective.
      expect(objs.filter((o) => o.leaderboard).length).toBeLessThanOrEqual(Math.ceil(objs.length / 2));
    }
  });

  it('random sessions mostly alternate effort and never have 3 of the same mode in a row', () => {
    let alternations = 0;
    let pairsOfNeighbours = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const plan = planRandom({ minutes: 20, length: 'normal', pool: ALL, players: FOUR, sleighEvery: 3, rng: seededRng(seed) });
      const objs = objectivesOf(plan).map((o) => objective(o.id)!);
      for (let i = 1; i < objs.length; i++) {
        pairsOfNeighbours++;
        if (objs[i].effort !== objs[i - 1].effort) alternations++;
      }
      for (let i = 2; i < objs.length - 1; i++) {
        expect(objs[i].mode === objs[i - 1].mode && objs[i].mode === objs[i - 2].mode).toBe(false);
      }
    }
    expect(alternations / pairsOfNeighbours).toBeGreaterThan(0.75);
  });

  it('longer games plan more objectives; with 2 players there are no pairs objectives', () => {
    const p5 = planRandom({ minutes: 5, length: 'normal', pool: ALL, players: FOUR, sleighEvery: 3, rng: seededRng(4) });
    const p30 = planRandom({ minutes: 30, length: 'normal', pool: ALL, players: FOUR, sleighEvery: 3, rng: seededRng(4) });
    expect(objectivesOf(p30).length).toBeGreaterThan(objectivesOf(p5).length * 3);
    const two = planRandom({ minutes: 20, length: 'normal', pool: ALL, players: [1, 2], sleighEvery: 3, rng: seededRng(4) });
    expect(objectivesOf(two).some((o) => objective(o.id)!.mode === 'pairs')).toBe(false);
  });

  it('pairs get a fresh pairing each time, and team objectives include everybody', () => {
    const items: PlanItem[] = ['pairRate', 'ghostCrew', 'pairLadder', 'pairRate'].map((id) => ({ kind: 'objective', id, leaderboard: true }));
    const out = objectivesOf(assignGroups(items, FOUR, seededRng(1)));
    expect(out[1].groups).toEqual([[1, 2, 3, 4]]);
    const key = (g?: Slot[][]) => JSON.stringify(g);
    expect(key(out[0].groups)).not.toBe(key(out[2].groups));
    expect(key(out[2].groups)).not.toBe(key(out[3].groups));
    for (const o of [out[0], out[2], out[3]]) expect(o.groups!.flat().sort()).toEqual([1, 2, 3, 4]);
  });

  it('ready-made sessions and "My session" become playlists; too few players fall back to solo', () => {
    for (const list of Object.values(READY_SESSIONS)) {
      const plan = planFixed(list, { players: FOUR, minutes: 10, rng: seededRng(1) });
      expect(objectivesOf(plan).length).toBe(list.filter((x) => x !== 'sleigh').length);
      const secs = planSeconds(plan, 'normal', 10);
      expect(secs / 60).toBeGreaterThan(8);
      expect(secs / 60).toBeLessThan(11.5);
    }
    const solo = planFixed(['pairRate', 'sleigh', 'ghostCrew'], { players: [1], minutes: 10, rng: seededRng(1) });
    expect(objectivesOf(solo).map((o) => o.id)).toEqual(['hitTheRate', 'ghostRhythm']);
    // A break at the start or end is dropped.
    expect(planFixed(['sleigh', 'hitTheRate', 'sleigh'], { players: FOUR, minutes: 10, rng: seededRng(1) }).length).toBe(1);
  });
});

describe('baselines', () => {
  it('uses the median of the warm-up strokes, per value', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    const strokes = [140, 150, 160, 400, 155].map((p, i) =>
      stroke(1, i * 3000, { powerW: p, paceS500: 120 + i, driveLengthM: 1.4, strokeDistanceM: 9, peakForceLbf: 200, driveTimeS: 1, recoveryTimeS: 2 }));
    const b = computeBaseline(strokes);
    expect(b.powerW).toBe(155); // the one wild stroke (400 W) does not move the median
    expect(b.splitS500).toBe(122);
    expect(b.ratio).toBe(2);
    expect(b.measured).toBe(true);
    expect(computeBaseline(strokes.slice(0, 2)).measured).toBe(false);
  });

  it('splits pair names', () => {
    expect(personNames('Kari & Ola')).toEqual(['Kari', 'Ola']);
    expect(personNames('Kari and Ola')).toEqual(['Kari', 'Ola']);
    expect(personNames('Kari')).toEqual(['Kari']);
  });
});

describe('scoring for the new objectives', () => {
  it('Freeze! gives 1000/800/600/400 by reaction, scaled per freeze', () => {
    expect(freezePlacePoints({ 1: 0.8, 2: 0.3, 3: null, 4: 1.2 })).toEqual({
      1: { place: 2, points: 800 }, 2: { place: 1, points: 1000 }, 3: { place: null, points: 0 }, 4: { place: 3, points: 600 },
    });
    expect(freezePlacePoints({ 1: 0.5 }, 1 / 3)[1].points).toBe(333);
    expect(freezeThresholdW(60)).toBe(30);
    expect(freezeThresholdW(200)).toBe(70);
  });

  it('Split Sniper: share on target plus sniper streaks', () => {
    expect(sniperPoints(Array(10).fill(true)).points).toBe(800 + 100);
    expect(sniperPoints([true, true, true, true, false, true]).streaks).toBe(0);
    expect(sniperPoints([]).points).toBe(0);
  });

  it('steady points fall with split variation compared to own split', () => {
    expect(steadyPoints([130, 130, 130], 130)).toBe(200);
    expect(steadyPoints([125, 135, 125, 135], 130)).toBe(8); // ±5 s at 2:10 ≈ 3.8%: almost nothing
    expect(steadyPoints([129, 131, 130, 130], 130)).toBeGreaterThan(150);
  });

  it('team and pairs: half your own points plus half the group average; the better pair gets a bonus', () => {
    const team = groupScores({ 1: 900, 2: 100 }, [{ name: 'Crew', members: [1, 2] }], 'team');
    expect(team.points).toEqual({ 1: 450 + 250, 2: 50 + 250 });
    const pairs = groupScores({ 1: 800, 2: 600, 3: 200, 4: 400 }, [{ name: 'A', members: [1, 2] }, { name: 'B', members: [3, 4] }], 'pairs');
    expect(pairs.groups[0].won).toBe(true);
    expect(pairs.points[1]).toBe(400 + 350 + PAIR_WIN_BONUS);
    expect(pairs.points[3]).toBe(100 + 150);
  });

  it('the tuner speaks the language of each target', () => {
    const g = { tolerance: 1, closeBand: 1.5, span: 5 };
    expect(tunerHint({ ...g, kind: 'rate', value: 20, target: 24 }).hint).toContain('UP 4');
    expect(tunerHint({ ...g, kind: 'split', value: 135, target: 130 }).hint).toContain('FASTER');
    expect(tunerHint({ ...g, kind: 'split', value: 130.5, target: 130 }).cls).toBe('on');
    expect(tunerHint({ ...g, kind: 'pressure', value: 140, target: 115, tolerance: 0, atLeast: true }).cls).toBe('on');
    expect(tunerHint({ ...g, kind: 'pressure', value: 100, target: 115, tolerance: 0, atLeast: true }).hint).toContain('HARDER');
    expect(tunerHint({ ...g, kind: 'ratio', value: 1.4, target: 2, tolerance: 0, closeBand: 0.3, atLeast: true }).cls).toBe('off');
  });
});

describe('the six round types', () => {
  it('every objective can be created with the three lengths and has labels', () => {
    for (const o of OBJECTIVES) {
      for (const len of ['short', 'normal', 'long'] as const) {
        const r = createRound(o.id, len);
        expect(r.durationS).toBeGreaterThanOrEqual(20);
        expect(r.durationS).toBeLessThanOrEqual(90);
        expect(r.mode).toBe(o.mode);
      }
    }
  });

  it('Rate Ladder scores each of its 4 steps', () => {
    const r = createRound('rateLadder');
    const c = ctxFor([1], { rng: () => 0.9 }); // 0.9 = not a surprise ladder: 20, 22, 24, 26
    r.start(c);
    // Perfect rower: on each step's rate from 1 s after the step starts.
    let tt = 1000;
    for (const rate of [20, 22, 24, 26]) {
      const end = tt - 1000 + 15000;
      for (; tt < end; tt += 2500) {
        r.onTick(tt);
        r.onStroke(stroke(1, tt, { instRate: rate }));
      }
      tt = end + 1000;
    }
    r.onTick(60000);
    const res = r.result().perSlot[1];
    expect(res.points).toBeGreaterThan(900);
    expect(res.hit).toBe(true);
    expect(c.effects.filter((e) => e.kind === 'voice').length).toBe(4);
  });

  it('Freeze! ranks by who goes easy first and catches early elves', () => {
    const plan = freezePlan(1, () => 0.5).map((f) => ({ ...f }));
    const r = createRound('freeze');
    const c = ctxFor([1, 2, 3]);
    r.start(c);
    // Use the round's own timing: find the call moment by ticking until the call changes.
    let callT = 0;
    for (let tt = 0; tt < 20000; tt += 100) {
      r.onTick(tt);
      if (r.call().includes('EASY')) { callT = tt; break; }
    }
    expect(callT).toBeGreaterThan(5000);
    // Rower 1 rows hard, then goes easy 0.6 s after the call. Rower 2 easy 1.5 s after. Rower 3 easy too early.
    for (let tt = 1000; tt < callT; tt += 2500) {
      r.onStroke(stroke(1, tt, { powerW: 160 }));
      r.onStroke(stroke(2, tt + 300, { powerW: 160 }));
      r.onStroke(stroke(3, tt + 600, { powerW: tt > callT - 3000 ? 20 : 160 }));
    }
    r.onStroke(stroke(1, callT + 600, { powerW: 20 }));
    r.onStroke(stroke(2, callT + 1500, { powerW: 20 }));
    r.onTick(callT + 3000);
    const v1 = r.liveView(1);
    expect(v1.big?.kind === 'text' && v1.big.text).toBe('1st!');
    const v3 = r.liveView(3);
    expect(v3.big?.kind === 'text' && v3.big.text).toBe('Too early, elf!');
    expect(plan.length).toBe(1);
  });

  it('Freeze!: stopping before the call, or not rowing in this freeze, earns nothing', () => {
    const r = createRound('freeze', 'short'); // two freezes
    const c = ctxFor([1, 2]);
    r.start(c);
    const calls: number[] = [];
    let wasEasy = false;
    // Player 1 takes one hard stroke at 1 s and then sits still. Player 2 rows and freezes properly.
    r.onStroke(stroke(1, 1000, { powerW: 160 }));
    let next2 = 500;
    for (let tt = 0; tt < 40000; tt += 100) {
      r.onTick(tt);
      const easy = r.call().includes('EASY');
      if (easy && !wasEasy) calls.push(tt);
      wasEasy = easy;
      if (tt >= next2) {
        r.onStroke(stroke(2, tt, { powerW: easy ? 20 : 160 }));
        next2 = tt + 2500;
      }
    }
    expect(calls.length).toBe(2);
    const res = r.result().perSlot;
    expect(res[1].points).toBe(50); // only the participation minimum
    expect(res[2].points).toBeGreaterThanOrEqual(1000);
  });

  it('pausing a live Rate Ladder does not skip steps', () => {
    const g = new GameMachine({ rng: seededRng(3), settings: { order: 'mine', myItems: ['rateLadder'], warmup: false } });
    g.tick(0);
    g.press('space');
    g.setSlot(1, { mode: 'manual' });
    [1, 2, 3].forEach((n) => g.stroke(stroke(1, n * 1000)));
    g.press('space');
    g.press('space');
    g.press('skip');
    g.press('skip');
    expect(g.phase).toBe('live');
    const t0 = g.now;
    const step1 = g.round!.call();
    g.tick(t0 + 5000);
    g.press('pause');
    g.tick(t0 + 40000);
    g.press('pause');
    g.tick(t0 + 40100);
    expect(g.round!.call()).toBe(step1); // still on the first step
    expect(g.round!.intent(1).targetRate).toBe(Number(step1.match(/\d+/)![0]));
  });

  it('the prepared plan is redrawn when players change on the settings screen', () => {
    const g = new GameMachine({ rng: seededRng(3), settings: { order: 'christmasMix' } });
    g.tick(0);
    g.press('space');
    for (const s of FOUR) {
      g.setSlot(s, { mode: 'bot' });
      [1, 2, 3].forEach((n) => g.stroke(stroke(s, n * 1000)));
    }
    g.press('space');
    expect(objectivesOf(g.preparePlan()).map((o) => o.id)).toContain('pairRate');
    g.setSlot(4, { mode: 'off' });
    expect(objectivesOf(g.preparePlan()).map((o) => o.id)).not.toContain('pairRate');
  });

  it('Ghost Rhythm: the ghost changes rate every 10-15 s by at least 2', () => {
    const p = ghostPlan(60, seededRng(3));
    for (let i = 1; i < p.length; i++) {
      expect(p[i].atS - p[i - 1].atS).toBeGreaterThanOrEqual(10);
      expect(p[i].atS - p[i - 1].atS).toBeLessThanOrEqual(15);
      expect(Math.abs(p[i].rate - p[i - 1].rate)).toBeGreaterThanOrEqual(2);
      expect(p[i].rate).toBeGreaterThanOrEqual(18);
      expect(p[i].rate).toBeLessThanOrEqual(26);
    }
  });

  it('Chunk Club counts each player\'s own strokes: strong, technique, steady', () => {
    const r = createRound('chunkClub');
    const c = ctxFor([1]);
    r.start(c);
    let tt = 1000;
    const add = (o: Partial<StrokeEvent>) => { r.onTick(tt); r.onStroke(stroke(1, tt, o)); tt += 3000; };
    expect(r.intent(1).pressure).toBeGreaterThan(1);
    for (let i = 0; i < 10; i++) add({ powerW: 200, instRate: 24 });                                     // 200 ≥ 115% of 160
    expect(r.intent(1).ratio).toBeGreaterThan(1.9);
    for (let i = 0; i < 10; i++) add({ instRate: 19, driveTimeS: 1, recoveryTimeS: 2.16 });                // slow slide
    for (let i = 0; i < 10; i++) add({ paceS500: 128 });                                                   // perfectly steady
    const res = r.result().perSlot[1];
    expect(res.points).toBe(10 * 30 + 10 * 30 + 200 + 200);
    expect(r.liveView(1).big).toMatchObject({ kind: 'text', text: '✓ DONE' });
    r.onTick(tt + 3000);
    expect(r.done?.()).toBe(true);
  });
});

describe('warm-up, Sleigh break and SWAP', () => {
  it('pairs warm up one after the other, and after a SWAP the other person\'s numbers are used', () => {
    const g = new GameMachine({
      rng: seededRng(5),
      settings: { order: 'mine', myItems: ['splitSniper', 'sleigh', 'splitSniper'], warmup: true },
    });
    g.tick(0);
    g.press('space');
    g.setSlot(1, { mode: 'manual', names: 'Kari & Ola' });
    [1, 2, 3].forEach((n) => g.stroke(stroke(1, n * 1000)));
    g.press('space');
    g.press('space');
    expect(g.phase).toBe('warmup');
    expect(g.rowerName(1)).toBe('Kari');
    const start = g.phaseStartMs;
    const half = (g.warmupDurationS * 1000) / 2;
    // Kari rows 2:00 splits, Ola 2:20.
    for (let tt = start; tt < start + half; tt += 2500) { g.tick(tt); g.stroke(stroke(1, tt, { paceS500: 120, powerW: 200 })); }
    g.tick(start + half + 10);
    expect(g.rowerName(1)).toBe('Ola');
    for (let tt = start + half + 100; tt < start + 2 * half; tt += 2500) { g.tick(tt); g.stroke(stroke(1, tt, { paceS500: 140, powerW: 130 })); }
    g.tick(start + 2 * half + 100);
    expect(g.phase).toBe('intro');
    expect(g.baselines[personKey(1, 0)].splitS500).toBe(120);
    expect(g.baselines[personKey(1, 1)].splitS500).toBe(140);
    // Ola is on the erg now, so the first Split Sniper uses Ola's split.
    expect(g.baselineFor(1).splitS500).toBe(140);
    g.press('skip'); g.press('skip'); // intro → countdown → live
    expect(g.round!.liveView(1).gauge?.target).toBe(140);
    g.press('skip'); // end round → result
    g.press('space'); // result → (no leaderboard in short games after objective 1) → sleigh
    expect(g.phase).toBe('sleigh');
    expect(g.rowerName(1)).toBe('Kari'); // SWAP!
    expect(g.drainEffects()).toContainEqual({ kind: 'voice', text: 'Sleigh break! Pairs, SWAP!' });
    g.press('space'); // → intro of the second Split Sniper
    g.press('skip'); g.press('skip');
    expect(g.round!.liveView(1).gauge?.target).toBe(120); // Kari's own split
  });

  it('a whole 10-minute bot session with every objective plays through', () => {
    const { game } = simulateGame({ seed: 11, bots: ['steady', 'beginner', 'showoff', 'steady'], settings: { gameMinutes: 10 } });
    expect(game.phase).toBe('podium');
    expect(game.history.length).toBeGreaterThanOrEqual(5);
    const modes = game.history.map((h) => h.mode);
    expect(modes).toContain('team');
    expect(modes).toContain('versus');
    for (const s of game.activeSlots) expect(game.baselines[personKey(s, 0)].measured).toBe(true);
    // Team objectives record the crew's score.
    const team = game.history.find((h) => h.mode === 'team')!;
    expect(team.result.groups?.[0].members.length).toBe(4);
  });

  it('every ready-made session plays to the podium with 4 bots', () => {
    for (const order of Object.keys(READY_SESSIONS)) {
      const { game } = simulateGame({ seed: 2, bots: ['steady', 'beginner', 'showoff', 'steady'], settings: { order } });
      expect(game.phase).toBe('podium');
      expect(game.history.length).toBe(READY_SESSIONS[order].filter((x) => x !== 'sleigh').length);
    }
  });
});

describe('smarter bots and richer stroke data', () => {
  const rowFor = (kind: 'steady' | 'showoff', intent: object, ms = 40000) => {
    const bot = new SimulatedErgAdapter(1, kind, seededRng(9));
    const strokes: StrokeEvent[] = [];
    bot.onStroke((e) => strokes.push(e));
    void bot.connect();
    bot.setIntent(intent, 0);
    for (let tt = 0; tt <= ms; tt += 100) bot.step(tt);
    return strokes.slice(-8);
  };
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  it('bots follow pressure calls as a share of their normal (warm-up) power (show-offs ignore light)', () => {
    // "Normal" is the warm-up stroke at rate 20; pressure calls are a share of it, whatever the rate.
    const normal = avg(rowFor('steady', { targetRate: 20 }).map((e) => e.powerW));
    const light = avg(rowFor('steady', { targetRate: 22, pressure: 0.5 }).map((e) => e.powerW));
    const half = avg(rowFor('steady', { targetRate: 22, pressure: 0.75 }).map((e) => e.powerW));
    const strong = avg(rowFor('steady', { targetRate: 22, pressure: 1.2 }).map((e) => e.powerW));
    expect(light / normal).toBeGreaterThan(0.4);
    expect(light / normal).toBeLessThan(0.6);
    expect(half / normal).toBeGreaterThan(0.65);
    expect(half / normal).toBeLessThan(0.85);
    expect(strong / normal).toBeGreaterThan(1.12);
    const showLight = avg(rowFor('showoff', { targetRate: 22, pressure: 0.5 }).map((e) => e.powerW));
    const showNormal = avg(rowFor('showoff', { targetRate: 20 }).map((e) => e.powerW));
    expect(showLight / showNormal).toBeGreaterThan(light / normal + 0.1); // show-offs barely ease off
  });

  it('bots do a slow slide and pauses when asked', () => {
    const ratio = avg(rowFor('steady', { targetRate: 19, ratio: 2.1 }).map((e) => e.recoveryTimeS / e.driveTimeS));
    expect(ratio).toBeGreaterThanOrEqual(2.05);
    const normalRec = avg(rowFor('steady', { targetRate: 20 }).map((e) => e.recoveryTimeS));
    const pauseRec = avg(rowFor('steady', { targetRate: 20, pause: true }).map((e) => e.recoveryTimeS));
    expect(pauseRec - normalRec).toBeGreaterThan(1.4);
  });

  it('bot strokes carry drive length, stroke distance, force and work; samples carry a drag factor', () => {
    const bot = new SimulatedErgAdapter(1, 'steady', seededRng(2));
    const strokes: StrokeEvent[] = [];
    let drag = 0;
    bot.onStroke((e) => strokes.push(e));
    bot.onSample((s) => (drag = s.dragFactor ?? 0));
    void bot.connect();
    for (let tt = 0; tt <= 20000; tt += 100) bot.step(tt);
    const e = strokes[strokes.length - 1];
    expect(e.driveLengthM).toBeGreaterThan(1.3);
    expect(e.strokeDistanceM).toBeGreaterThan(5);
    expect(e.peakForceLbf).toBeGreaterThan(e.avgForceLbf!);
    expect(e.workJ).toBeGreaterThan(200);
    expect(drag).toBeGreaterThanOrEqual(115);
    expect(drag).toBeLessThanOrEqual(128);
  });
});
