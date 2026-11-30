// Ghost Rhythm: the ghost's rate is shown in the call and said out loud at every change.
import { describe, expect, it } from 'vitest';
import { simulateGame } from '../src/game/simulate';

describe('ghost rate', () => {
  it('says the ghost rate at the start and at every change', () => {
    const { game, effects } = simulateGame({
      seed: 4, bots: ['steady', 'steady'], fast: true,
      settings: { order: 'mine', myItems: ['ghostRhythm'], warmup: false },
    });
    expect(game.history.map((h) => h.roundId)).toEqual(['ghostRhythm']);
    const said = effects.filter((e) => e.kind === 'voice').map((e) => (e as { text: string }).text);
    expect(said.some((x) => /^Follow the ghost! Rate \d+\.$/.test(x))).toBe(true);
    expect(said.filter((x) => /^Ghost rate \d+!$/.test(x)).length).toBeGreaterThanOrEqual(2);
  });
});
