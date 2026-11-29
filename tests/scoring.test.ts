import { describe, expect, it } from 'vitest';
import {
  holdPoints, isOnTarget, rateStatus, reactionPoints, scoreRateStretch, streakBonus, withParticipation,
} from '../src/game/scoring';

describe('scoring', () => {
  it('reaction points fall linearly from 500 to 0 at 15 s', () => {
    expect(reactionPoints(0)).toBe(500);
    expect(reactionPoints(7.5)).toBe(250);
    expect(reactionPoints(15)).toBe(0);
    expect(reactionPoints(30)).toBe(0);
    expect(reactionPoints(null)).toBe(0);
  });

  it('hold points are the on-target share times 500', () => {
    expect(holdPoints(1)).toBe(500);
    expect(holdPoints(0.5)).toBe(250);
    expect(holdPoints(-1)).toBe(0);
    expect(holdPoints(2)).toBe(500);
  });

  it('tolerance band and lane status', () => {
    expect(isOnTarget(23, 22, 1)).toBe(true);
    expect(isOnTarget(23.1, 22, 1)).toBe(false);
    expect(rateStatus(22.4, 22, 1, 1.5)).toBe('on');
    expect(rateStatus(24, 22, 1, 1.5)).toBe('close');
    expect(rateStatus(26, 22, 1, 1.5)).toBe('off');
    expect(rateStatus(undefined, 22, 1, 1.5)).toBe('idle');
  });

  it('streak bonus: +100 per consecutive hit, max +300', () => {
    expect(streakBonus(1)).toBe(0);
    expect(streakBonus(2)).toBe(100);
    expect(streakBonus(3)).toBe(200);
    expect(streakBonus(4)).toBe(300);
    expect(streakBonus(10)).toBe(300);
  });

  it('participation minimum only for players who rowed', () => {
    expect(withParticipation(0, 5)).toBe(50);
    expect(withParticipation(700, 5)).toBe(700);
    expect(withParticipation(0, 0)).toBe(0);
  });

  it('scores a rate stretch: reaction from GO, hold after the first hit', () => {
    const go = 10_000;
    const strokes = [
      { t: 9_000, rate: 22 },   // before GO: ignored for reaction
      { t: 11_000, rate: 19 },
      { t: 13_000, rate: 21.5 }, // first hit at 3 s
      { t: 16_000, rate: 22 },
      { t: 19_000, rate: 25 },   // off
      { t: 22_000, rate: 22.5 },
      { t: 25_000, rate: 21 },
    ];
    const s = scoreRateStretch(strokes, go, 22, 1);
    expect(s.reactionS).toBeCloseTo(3);
    expect(s.holdShare).toBeCloseTo(0.75);
    expect(s.points).toBe(400 + 375);
    expect(s.hit).toBe(true);
  });

  it('never hitting gives 0 (before participation)', () => {
    const s = scoreRateStretch([{ t: 1000, rate: 30 }], 0, 20, 1);
    expect(s.reactionS).toBeNull();
    expect(s.points).toBe(0);
    expect(s.hit).toBe(false);
  });

  it('a round is worth at most 1000 points', () => {
    const strokes = Array.from({ length: 20 }, (_, i) => ({ t: i * 2500, rate: 24 }));
    expect(scoreRateStretch(strokes, 0, 24, 1).points).toBe(1000);
  });
});

describe('live points (the meter)', () => {
  it('starts with reaction points and grows to the final score by the end of the round', async () => {
    const { livePoints } = await import('../src/game/scoring');
    const strokes = Array.from({ length: 10 }, (_, i) => ({ t: 3000 + i * 3000, rate: 22 }));
    const sc = scoreRateStretch(strokes, 0, 22, 1);
    expect(livePoints(sc, 0, 45000)).toBe(0 + 400); // hit at 3 s: 400 reaction points straight away
    expect(livePoints(sc, 24000, 45000)).toBe(400 + 250); // halfway through the rest of the round
    expect(livePoints(sc, 45000, 45000)).toBe(sc.points);
    expect(livePoints(scoreRateStretch([{ t: 1000, rate: 30 }], 0, 22, 1), 5000, 45000)).toBe(0);
  });
});
