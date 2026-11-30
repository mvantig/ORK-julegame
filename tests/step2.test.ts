// Step 2: the new solo objectives (and Steady Sleigh, versus).
import { describe, expect, it } from 'vitest';
import { seededRng } from '../src/game/rng';
import { simulateGame } from '../src/game/simulate';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { tunerHint } from '../src/game/gauge';
import { QUIZ } from '../src/game/quiz';
import { OBJECTIVES, createRound } from '../src/game/rounds';
import { createPressureLadder, pressureOrder } from '../src/game/rounds/pressureLadder';
import { createRatioMaster, createSleighGlide } from '../src/game/rounds/technique';
import { createBlindRate } from '../src/game/rounds/blindRate';
import { createUpTwo, planRateChanges, scoreChange } from '../src/game/rounds/upTwo';
import { createHoldTheLine, lockedSplit } from '../src/game/rounds/holdTheLine';
import { createSteadySleigh, spreadShare, steadyPlaces } from '../src/game/rounds/steadySleigh';
import { answerFor, createQuizRow } from '../src/game/rounds/quizRow';
import type { Slot, StrokeEvent } from '../src/erg/types';
import type { Effect, RoundContext, RoundType } from '../src/game/types';

const base = { ...DEFAULT_BASELINE, measured: true }; // 160 W, 2:10 split, 10 m per stroke, rate 20

function ctx(slots: Slot[], durationS: number, effects: Effect[] = []): RoundContext {
  const baselines: Record<number, typeof base> = {};
  for (const s of slots) baselines[s] = { ...base };
  return {
    slots, baselines, tolerance: 1, closeBand: 1.5, durationS, timeScale: 1, startMs: 0,
    rng: seededRng(4), emit: (e) => effects.push(e),
  };
}

/** One stroke at a rate, with optional extras (power, split, ratio...). */
function stroke(slot: Slot, t: number, rate: number, extra: Partial<StrokeEvent> & { ratio?: number } = {}): StrokeEvent {
  const cycle = 60 / rate;
  const ratio = extra.ratio ?? 2;
  const drive = cycle / (1 + ratio);
  return {
    slot, t, strokeCount: 0, driveTimeS: drive, recoveryTimeS: cycle - drive, powerW: 160, paceS500: 130, instRate: rate, ...extra,
  };
}

/** Row strokes every `every` ms from `from` to `to`, letting the round tick in between. */
function row(r: RoundType, slot: Slot, from: number, to: number, every: number, make: (t: number) => StrokeEvent) {
  for (let t = from; t < to; t += every) {
    r.onTick(t);
    r.onStroke(make(t));
  }
}

describe('all step 2 objectives', () => {
  const ids = ['pressureLadder', 'upTwo', 'quizRow', 'blindRate', 'ratioMaster', 'sleighGlide', 'holdTheLine', 'steadySleigh'];

  it('are in the objective list with labels', () => {
    for (const id of ids) {
      const e = OBJECTIVES.find((o) => o.id === id);
      expect(e, id).toBeTruthy();
      const r = createRound(id);
      expect(r.name.length).toBeGreaterThan(3);
      expect(r.durationS).toBeGreaterThanOrEqual(30);
      expect(r.durationS).toBeLessThanOrEqual(75);
    }
  });

  it('a 4-bot game of only the new objectives runs to the podium, everyone scores', () => {
    const { game } = simulateGame({ seed: 11, bots: ['steady', 'beginner', 'showoff', 'steady'], settings: { order: 'mine', myItems: ids, warmup: true } });
    expect(game.phase).toBe('podium');
    expect(game.history.map((h) => h.roundId)).toEqual(ids);
    for (const h of game.history) {
      const pts = game.activeSlots.map((s) => h.result.perSlot[s].points);
      expect(Math.max(...pts), h.roundId).toBeGreaterThan(200); // a steady bot can do every one
    }
  });
});

describe('Pressure Ladder', () => {
  it('plays every level, never the same twice in a row', () => {
    for (let seed = 1; seed < 20; seed++) {
      const o = pressureOrder(4, seededRng(seed));
      expect(new Set(o).size).toBe(3);
      for (let i = 1; i < o.length; i++) expect(o[i]).not.toBe(o[i - 1]);
    }
  });

  it('pays for following the calls, against your own normal power', () => {
    const r = createPressureLadder();
    const c = ctx([1, 2], 60);
    r.start(c);
    const share = { light: 0.5, half: 0.75, full: 1.1 } as Record<string, number>;
    for (let t = 0; t < 60_000; t += 2700) {
      r.onTick(t);
      const lvl = (r.intent(1).pressure ?? 1) >= 1 ? 'full' : (r.intent(1).pressure ?? 1) > 0.6 ? 'half' : 'light';
      r.onStroke(stroke(1, t, 22, { powerW: 160 * share[lvl] })); // follows the calls
      r.onStroke(stroke(2, t, 22, { powerW: 200 }));              // always pulls hard
    }
    const res = r.result().perSlot;
    expect(res[1].points).toBeGreaterThan(950);
    expect(res[2].points).toBeLessThan(400);
  });

  it('only counts strokes at the called rate, and steers the rate first', () => {
    const r = createPressureLadder();
    r.start(ctx([1], 60));
    const share = { light: 0.5, half: 0.75, full: 1.1 } as Record<string, number>;
    for (let t = 0; t < 60_000; t += 1700) {
      r.onTick(t);
      const p = r.intent(1).pressure ?? 1;
      const lvl = p >= 1 ? 'full' : p > 0.6 ? 'half' : 'light';
      r.onStroke(stroke(1, t, 35, { powerW: 160 * share[lvl] })); // right pressure, far too fast
    }
    expect(r.result().perSlot[1].points).toBe(50);
    expect(r.liveView(1).gauge?.kind).toBe('rate');
  });
});

describe('Ratio Master and Sleigh Glide', () => {
  it('Ratio Master: a slow slide at rate 20 counts, a rushed slide or the wrong rate does not', () => {
    const r = createRatioMaster();
    r.start(ctx([1, 2, 3], 45));
    row(r, 1, 0, 45_000, 3000, (t) => stroke(1, t, 20, { ratio: 2.3 }));
    row(r, 2, 0, 45_000, 3000, (t) => stroke(2, t, 20, { ratio: 1.5 }));
    row(r, 3, 0, 45_000, 2300, (t) => stroke(3, t, 26, { ratio: 2.5 }));
    const res = r.result().perSlot;
    expect(res[1].points).toBeGreaterThanOrEqual(900);
    expect(res[2].points).toBe(50);
    expect(res[3].points).toBe(50);
    // At rate 26 the lane steers the rate first.
    expect(r.liveView(3).gauge?.kind).toBe('rate');
    expect(r.liveView(1).gauge?.kind).toBe('ratio');
  });

  it('Sleigh Glide: strokes further than your normal count (8% more on Normal)', () => {
    const r = createSleighGlide();
    r.start(ctx([1, 2], 45));
    row(r, 1, 0, 45_000, 3000, (t) => stroke(1, t, 20, { strokeDistanceM: 11 }));
    row(r, 2, 0, 45_000, 3000, (t) => stroke(2, t, 20, { strokeDistanceM: 10.2 }));
    const res = r.result().perSlot;
    expect(res[1].points).toBeGreaterThanOrEqual(900);
    expect(res[2].points).toBe(50);
    expect(r.liveView(1).big).toMatchObject({ kind: 'text', text: '110%' });
    expect(tunerHint(r.liveView(2).gauge!).cls).not.toBe('on');
  });
});

describe('Blind Rate', () => {
  it('hides everything during the round and reveals the average at the end', () => {
    const r = createBlindRate({ target: 24 });
    r.start(ctx([1], 45));
    row(r, 1, 0, 45_000, 2500, (t) => stroke(1, t, 24));
    const v = r.liveView(1);
    expect(v.gauge).toBeUndefined();
    expect(v.rate).toBeUndefined();
    expect(v.points).toBe(0);
    expect(v.status).not.toBe('on');
    const res = r.result().perSlot[1];
    expect(res.points).toBeGreaterThanOrEqual(900);
    expect(res.note).toContain('24.0');
  });
});

describe('Up Two in Two', () => {
  it('plans changes inside 18-28, the first one up', () => {
    for (let seed = 1; seed < 20; seed++) {
      const ch = planRateChanges(0, 9000, 9000, 45_000, 26, 18, 28, seededRng(seed));
      expect(ch.length).toBe(4);
      expect(ch[0].to).toBe(28);
      for (const c of ch) {
        expect(Math.abs(c.to - c.from)).toBe(2);
        expect(c.to).toBeGreaterThanOrEqual(18);
        expect(c.to).toBeLessThanOrEqual(28);
      }
    }
  });

  it('a clean change is on the new rate within 2 strokes', () => {
    const ch = { atMs: 10_000, from: 20, to: 22 };
    const quick = [{ t: 10_300, rate: 20 }, { t: 13_000, rate: 21 }, { t: 15_800, rate: 22 }, { t: 18_500, rate: 22 }];
    const slow = [{ t: 13_000, rate: 20 }, { t: 15_900, rate: 21 }, { t: 18_600, rate: 22.6 }];
    expect(scoreChange(quick, ch, 1).clean).toBe(true); // the stroke under way at the call does not count
    expect(scoreChange(slow, ch, 0.5).clean).toBe(false);
  });

  it('holding counts from the stroke after the change, even at a low rate', () => {
    // Rate 18 in a 9 s window: the call-time stroke is skipped, then a clean change and one held stroke.
    const ch = { atMs: 0, from: 20, to: 18 };
    const sc = scoreChange([{ t: 500, rate: 18 }, { t: 3833, rate: 18 }, { t: 7167, rate: 18 }], ch, 1);
    expect(sc.clean).toBe(true);
    expect(sc.hold).toBe(1);
  });

  it('a rower who changes cleanly every time scores close to 1000 and rings the bells', () => {
    const effects: Effect[] = [];
    const r = createUpTwo();
    r.start(ctx([1], 45, effects));
    for (let t = 0; t < 45_000; t += 1000) {
      r.onTick(t);
      if (t % 2000 === 0) r.onStroke(stroke(1, t + 900, r.intent(1).targetRate!));
    }
    expect(r.result().perSlot[1].points).toBeGreaterThan(900);
    expect(effects.filter((e) => e.kind === 'sfx' && e.name === 'bells').length).toBe(4);
  });
});

describe('Hold the Line', () => {
  it('locks the split you set, but never slower than your warm-up split', () => {
    expect(lockedSplit([120, 121, 119], 130)).toBe(120);
    expect(lockedSplit([140, 141], 130)).toBe(130);
    expect(lockedSplit([], 128.34)).toBe(128.3);
  });

  it('holding scores, fading does not', () => {
    const r = createHoldTheLine();
    r.start(ctx([1, 2], 60));
    for (let t = 0; t < 60_000; t += 2500) {
      r.onTick(t);
      r.onStroke(stroke(1, t, 24, { paceS500: 120 }));
      r.onStroke(stroke(2, t, 24, { paceS500: t < 15_000 ? 120 : 120 + (t - 15_000) / 3000 })); // fades 1 s every 3 s
    }
    const res = r.result().perSlot;
    expect(res[1].points).toBeGreaterThan(900);
    expect(res[2].points).toBeLessThan(300);
    // A split tuner where faster is also green.
    expect(tunerHint({ kind: 'split', value: 115, target: 120, tolerance: 1, closeBand: 1.5, span: 6, atLeast: true }).cls).toBe('on');
    expect(tunerHint({ kind: 'split', value: 123, target: 120, tolerance: 1, closeBand: 1.5, span: 6, atLeast: true }).cls).toBe('off');
  });
});

describe('Steady Sleigh', () => {
  it('ranks by spread, steadiest first', () => {
    expect(spreadShare([130, 130])).toBeNull();
    expect(spreadShare([130, 130, 130])).toBe(0);
    expect(steadyPlaces({ 1: 0.02, 2: 0.005, 3: null, 4: 0.01 })).toEqual({ 1: 3, 2: 1, 3: null, 4: 2 });
  });

  it('the steadiest rower wins, whatever their pace', () => {
    const r = createSteadySleigh();
    r.start(ctx([1, 2], 60));
    let k = 0;
    for (let t = 0; t < 60_000; t += 2500, k++) {
      r.onTick(t);
      r.onStroke(stroke(1, t, 22, { paceS500: 140 + (k % 2 ? 0.3 : -0.3) })); // slow but steady
      r.onStroke(stroke(2, t, 22, { paceS500: 105 + (k % 2 ? 3 : -3) }));     // fast but wobbly
    }
    const res = r.result().perSlot;
    expect(res[1].points).toBeGreaterThan(res[2].points);
    expect(res[1].note).toContain('1st');
  });
});

describe('Quiz Row', () => {
  it('has 30 questions with 4 different answers each', () => {
    expect(QUIZ.length).toBeGreaterThanOrEqual(30);
    for (const q of QUIZ) expect(new Set(q.a).size).toBe(4);
  });

  it('maps a rate to the nearest answer within 2 spm', () => {
    const rates = [18, 22, 26, 30];
    expect(answerFor(22.4, rates, 2)).toBe(1);
    expect(answerFor(29, rates, 2)).toBe(3);
    expect(answerFor(34, rates, 2)).toBeNull();
    expect(answerFor(undefined, rates, 2)).toBeNull();
  });

  it('the answer timer starts only when your rate picks the right answer', () => {
    const q = { q: 'Which reindeer has a red nose?', a: ['Rudolph', 'Dasher', 'Comet', 'Blitzen'] as [string, string, string, string] };
    const r = createQuizRow({ questions: [q] });
    r.start(ctx([1, 2], 18));
    const answers = (r.visual!() as { answers: { text: string; rate: number }[] }).answers;
    const right = answers.find((a) => a.text === 'Rudolph')!.rate;
    // Halfway between two answers, a tie goes to the lower one, so this picks a wrong answer.
    const between = right === 18 ? 24 : right - 2;
    for (let t = 0; t < 18_000; t += 500) {
      r.onTick(t);
      if (t === 500) r.onStroke(stroke(1, t, between));
      if (t === 3000) r.onStroke(stroke(2, t, right));
      if (t === 10_500) r.onStroke(stroke(1, t, right));
      if (t === 12_000) r.onStroke(stroke(1, t, right));
      if (t === 6000) r.onStroke(stroke(2, t, right));
    }
    const res = r.result().perSlot;
    expect(res[2].points).toBeGreaterThan(res[1].points); // the real early answer wins, with the +50
  });

  it('right and fast scores most; the reveal shows the answer', () => {
    const q = { q: 'Which reindeer has a red nose?', a: ['Rudolph', 'Dasher', 'Comet', 'Blitzen'] as [string, string, string, string] };
    const r = createQuizRow({ questions: [q] });
    r.start(ctx([1, 2, 3], 18));
    const v0 = r.visual!();
    expect(v0).toMatchObject({ kind: 'quiz', reveal: null });
    const correct = (v0 as { answers: { text: string; rate: number }[] }).answers.find((a) => a.text === 'Rudolph')!.rate;
    const wrong = (v0 as { answers: { text: string; rate: number }[] }).answers.find((a) => a.text === 'Dasher')!.rate;
    for (let t = 0; t < 18_000; t += 1000) {
      r.onTick(t);
      if (t % 3000 === 0) {
        r.onStroke(stroke(1, t + 500, correct));                // right at once
        r.onStroke(stroke(2, t + 500, t < 9000 ? wrong : correct)); // right, but late
        r.onStroke(stroke(3, t + 500, wrong));                  // wrong
      }
    }
    const v1 = r.visual!() as { reveal: number | null; answers: { text: string }[] };
    expect(v1.answers[v1.reveal!].text).toBe('Rudolph');
    const res = r.result().perSlot;
    expect(res[1].points).toBeGreaterThan(res[2].points);
    expect(res[2].points).toBeGreaterThan(res[3].points);
    expect(res[1].points).toBeGreaterThan(1000); // includes the +50 for the fastest right answer
    expect(r.liveView(1).status).toBe('on');
    expect(r.liveView(3).status).toBe('off');
  });
});
