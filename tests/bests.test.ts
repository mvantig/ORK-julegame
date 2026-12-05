// Single player: personal bests per objective and per game, and the "beat your best" line.
import { describe, expect, it } from 'vitest';
import { checkBest, gameBestId, nightBestKey, objectiveBestKey } from '../src/game/bests';
import { hypeFor } from '../src/game/hype';
import { simulateGame } from '../src/game/simulate';

describe('personal bests', () => {
  it('the first score sets the bar; only a higher score after that is a new best', () => {
    const b: Record<string, number> = {};
    const k = objectiveBestKey('Kari', 'hitTheRate', 'normal', 'normal');
    expect(checkBest(b, k, 500)).toEqual({ prev: undefined, isNew: false });
    expect(checkBest(b, k, 400)).toEqual({ prev: 500, isNew: false });
    expect(b[k]).toBe(500);
    expect(checkBest(b, k, 650)).toEqual({ prev: 500, isNew: true });
    expect(b[k]).toBe(650);
  });

  it('names match without case or extra spaces; length and difficulty keep scores apart', () => {
    expect(objectiveBestKey(' Kari ', 'x', 'normal', 'easy')).toBe(objectiveBestKey('kari', 'x', 'normal', 'easy'));
    expect(objectiveBestKey('Kari', 'x', 'short', 'easy')).not.toBe(objectiveBestKey('Kari', 'x', 'normal', 'easy'));
    const a = gameBestId([{ id: 'hitTheRate', length: 'normal' }, { id: 'freeze', length: 'normal' }], true);
    expect(nightBestKey('Kari', 'hard', a)).toBe(nightBestKey(' kari', 'hard', a));
    expect(nightBestKey('Kari', 'hard', a)).not.toBe(nightBestKey('Kari', 'easy', a));
  });

  it('rowing alone with a best on this objective: the card says "beat it"', () => {
    const solo = { objectiveNumber: 1, isLast: false, players: [{ name: 'Kari', total: 0, streak: 0 }] };
    expect(hypeFor({ ...solo, soloBest: 640 })).toEqual({ kind: 'beat', name: 'Kari', best: 640 });
    expect(hypeFor(solo).kind).toBe('first'); // never played it: the usual line
    expect(hypeFor({ ...solo, isLast: true, objectiveNumber: 3, soloBest: 640 }).kind).toBe('last');
    // With others, the race matters more than your own best.
    const two = { ...solo, players: [...solo.players, { name: 'Ola', total: 0, streak: 0 }], soloBest: 640 };
    expect(hypeFor(two).kind).toBe('first');
  });

  it('a second solo game remembers the first: bests on every objective, a best game, and the cheer', () => {
    const settings = { gameMinutes: 5, order: 'christmasMix' };
    const first = simulateGame({ seed: 5, bots: ['steady'], settings, fast: true });
    expect(first.game.phase).toBe('podium');
    expect(Object.keys(first.game.bests).filter((k) => k.startsWith('obj:')).length).toBeGreaterThan(0);
    expect(first.game.nightBests[1]).toEqual({ prev: undefined, isNew: false });
    // The first time on each objective sets the bar (an objective played twice compares with the first).
    const seen = new Set<string>();
    for (const h of first.game.history) {
      if (!seen.has(h.roundId)) expect(h.bests?.[1]?.prev).toBeUndefined();
      else expect(h.bests?.[1]?.prev).toBeDefined();
      seen.add(h.roundId);
    }

    // Play again with the same bests: every objective now has a best to beat.
    const second = simulateGame({ seed: 6, bots: ['showoff'], settings, fast: true, bests: { ...first.game.bests } });
    for (const h of second.game.history) expect(h.bests?.[1]?.prev).toBeDefined();
    const night = second.game.nightBests[1];
    expect(night.prev).toBe(first.game.totals[1]);
    expect(night.isNew).toBe(second.game.totals[1] > first.game.totals[1]);
    const newBests = second.game.history.filter((h) => h.bests?.[1]?.isNew).length;
    const cheers = second.effects.filter((e) => e.kind === 'voice' && e.text === 'New personal best!').length;
    expect(cheers).toBe(newBests);
  });
});
