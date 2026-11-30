// Transitions and motivating lines between objectives.
import { describe, expect, it } from 'vitest';
import { CLOSE_GAP, hypeFor, transitionFor } from '../src/game/hype';
import { GameMachine } from '../src/game/machine';
import { seededRng } from '../src/game/rng';
import { t } from '../src/i18n';

const p = (name: string, total: number, streak = 0) => ({ name, total, streak });

describe('transitions', () => {
  it('take turns, and the last objective gets its own', () => {
    expect([1, 2, 3, 4, 5].map((n) => transitionFor(n, false))).toEqual(['sleigh', 'snow', 'gift', 'stripes', 'sleigh']);
    expect(transitionFor(7, true)).toBe('final');
    expect(transitionFor(1, true)).toBe('sleigh'); // a one-objective game is not "final" from the start
  });

  it('play its own sound as the card comes in (the final one before the last objective)', () => {
    const g = new GameMachine({ rng: seededRng(1), settings: { order: 'mine', myItems: ['hitTheRate', 'hitTheRate'], warmup: false } });
    g.tick(0);
    g.press('space');
    g.setSlot(1, { mode: 'bot' });
    [1, 2, 3].forEach((n) => g.stroke({ slot: 1, t: n * 1000, strokeCount: n, driveTimeS: 0.9, recoveryTimeS: 2.1, powerW: 150, paceS500: 130, instRate: 20 }));
    g.press('space');
    g.drainEffects();
    g.press('space');
    expect(g.phase).toBe('intro');
    expect(g.drainEffects()).toContainEqual({ kind: 'sfx', name: 'trSleigh' }); // sleigh
    g.press('skip');
    g.press('skip');
    g.tick(g.now + 60_000);
    g.press('space');
    expect(g.phase).toBe('intro');
    expect(g.transition).toBe('final');
    expect(g.drainEffects()).toContainEqual({ kind: 'sfx', name: 'trFinal' });
  });
});

describe('hype lines', () => {
  it('first and last objectives', () => {
    expect(hypeFor({ objectiveNumber: 1, isLast: false, players: [p('Kari', 0), p('Ola', 0)] }).kind).toBe('first');
    expect(hypeFor({ objectiveNumber: 6, isLast: true, players: [p('Kari', 2000), p('Ola', 1900)] })).toEqual({ kind: 'last', gap: 100 });
  });

  it('a close race, a streak, a runaway leader', () => {
    const close = [p('Kari', 1500), p('Ola', 1500 - CLOSE_GAP + 10), p('Per', 300)];
    const kinds = new Set([2, 3, 4, 5].map((n) => hypeFor({ objectiveNumber: n, isLast: false, players: close }).kind));
    expect(kinds.has('close')).toBe(true);
    const streak = [p('Kari', 3000, 3), p('Ola', 1000)];
    const sk = [2, 3, 4, 5].map((n) => hypeFor({ objectiveNumber: n, isLast: false, players: streak }));
    expect(sk).toContainEqual({ kind: 'streak', name: 'Kari', n: 3 });
    expect(sk).toContainEqual({ kind: 'chase', leader: 'Kari', gap: 2000 });
  });

  it('every line has words, and none is unkind', () => {
    const lines = [
      t.hype.first, t.hype.last(50), t.hype.last(null), t.hype.close('A', 'B', 0), t.hype.close('A', 'B', 40),
      t.hype.streak('A', 3), t.hype.chase('A', 500), t.hype.solo('A'), ...t.hype.tips,
    ];
    for (const l of lines) {
      expect(l.length).toBeGreaterThan(10);
      expect(l.length).toBeLessThan(80); // fits one or two lines on the card
      expect(l).not.toMatch(/loser|last place|worst|slow/i);
    }
  });
});
