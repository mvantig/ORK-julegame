// Small fix batch: Micro Mayhem gauges for every micro-game, and podium titles for every objective.
import { describe, expect, it } from 'vitest';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { tunerHint } from '../src/game/gauge';
import { MICRO_POOL, MICROS, type MicroId, type MicroJudgeInput } from '../src/game/micro';
import { assignTitles } from '../src/game/podium';
import { OBJECTIVES } from '../src/game/rounds';
import { t } from '../src/i18n';
import type { Slot, StrokeEvent } from '../src/erg/types';
import type { RoundRecord } from '../src/game/machine';

const base = { ...DEFAULT_BASELINE, measured: true }; // rate 20, ratio 2: drive 1.0 s, recovery 2.0 s, 160 W

function stroke(extra: Partial<StrokeEvent> = {}): StrokeEvent {
  return {
    slot: 1, t: 0, strokeCount: 0, driveTimeS: 1, recoveryTimeS: 2, powerW: 160, paceS500: 130, instRate: 20,
    driveLengthM: 1.4, strokeDistanceM: 10, peakForceLbf: 180, ...extra,
  };
}

/** The tuner colour for the latest of these strokes. */
function colour(id: MicroId, strokes: StrokeEvent[], tolerance = 1) {
  const x = { strokes, base, rateAtCall: 20, tolerance } as MicroJudgeInput;
  const g = MICROS[id].gauge!(strokes[strokes.length - 1], x)!;
  return tunerHint(g).cls;
}

describe('Micro Mayhem gauges', () => {
  it('every micro-game shows a tuner, so a rower can see why a stroke missed', () => {
    for (const id of [...MICRO_POOL, 'tree'] as MicroId[]) expect(MICROS[id].gauge, id).toBeDefined();
  });

  it('Quick: green for a drive 10% shorter than normal, not for a normal drive', () => {
    expect(colour('quick', [stroke({ driveTimeS: 0.85 })])).toBe('on');
    expect(colour('quick', [stroke()])).not.toBe('on');
    expect(tunerHint(MICROS.quick.gauge!(stroke(), { strokes: [stroke()], base, rateAtCall: 20, tolerance: 1 })!).hint).toBe(t.tunerHints.drive.quicker);
  });

  it('Pause: green once the slide is 1.5 s longer than normal', () => {
    expect(colour('pause', [stroke({ recoveryTimeS: 3.6 })])).toBe('on');
    expect(colour('pause', [stroke({ recoveryTimeS: 2.2 })])).toBe('off');
    expect(tunerHint(MICROS.pause.gauge!(stroke(), { strokes: [stroke()], base, rateAtCall: 20, tolerance: 1 })!).hint).toBe(t.tunerHints.pause.longer);
  });

  it('Twins: green while each stroke matches the first, and green on every stroke means a pass', () => {
    const first = stroke();
    expect(colour('twins', [first])).toBe('on');
    expect(colour('twins', [first, stroke({ powerW: 165 })])).toBe('on');
    expect(colour('twins', [first, stroke({ powerW: 190 })])).not.toBe('on');
    // Same power but a much shorter stroke: not green, because Twins checks length too.
    expect(colour('twins', [first, stroke({ driveLengthM: 1.2 })])).not.toBe('on');
    for (const tol of [0.5, 1, 2]) {
      const g = MICROS.twins.gauge!(first, { strokes: [first], base, rateAtCall: 20, tolerance: tol } as MicroJudgeInput)!;
      const lo = stroke({ powerW: 160 * (1 - g.tolerance / 100) });
      const hi = stroke({ powerW: 160 * (1 + g.tolerance / 100) });
      expect(MICROS.twins.whole!({ strokes: [first, lo, hi], base, rateAtCall: 20, tolerance: tol }), `tolerance ${tol}`).toBe(true);
    }
  });

  it('Snowball: the target moves up with every stroke', () => {
    const a = stroke({ powerW: 170 });
    const b = stroke({ powerW: 190 });
    const x = (strokes: StrokeEvent[]) => ({ strokes, base, rateAtCall: 20, tolerance: 1 }) as MicroJudgeInput;
    expect(MICROS.snowball.gauge!(a, x([a]))!.target).toBe(100);
    const g = MICROS.snowball.gauge!(b, x([a, b]))!;
    expect(g.target).toBeGreaterThan(106); // must beat stroke 1 (106%)
    expect(colour('snowball', [a, b])).toBe('on');
    expect(colour('snowball', [b, a])).not.toBe('on'); // weaker than the one before
  });
});

describe('podium titles', () => {
  it('the winner of each newer objective gets its own title', () => {
    const ids = ['tugOfWar', 'kingOfTheHill', 'powerTenPairs', 'snowballSleigh', 'pauseDrill', 'microMayhem', 'upTwo', 'ratioMaster', 'sleighGlide'];
    for (const id of ids) {
      expect(OBJECTIVES.some((o) => o.id === id), id).toBe(true);
      const record = (winner: Slot) => ({
        roundId: id,
        result: { perSlot: { 1: { points: winner === 1 ? 900 : 100 }, 2: { points: winner === 2 ? 900 : 100 } } },
        ranksAfter: { 1: 1, 2: 2 },
      }) as unknown as RoundRecord;
      const titles = assignTitles([1, 2], [record(2)], { 1: 10, 2: 10 });
      const key = titles[2];
      expect(t.titles[key], `${id} title key ${key}`).toBeTruthy();
      expect(['comeback', 'jitter', 'sleighStar', 'starter', 'steady'], `${id} should have its own title`).not.toContain(key);
    }
  });
});
