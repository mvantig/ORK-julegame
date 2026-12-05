// Runs a whole game without a browser, as fast as the computer can. Used by tests.
import { ErgManager } from '../erg/manager';
import { GameMachine, type BotKind, type Settings } from './machine';
import { seededRng } from './rng';
import type { Effect } from './types';
import type { Slot } from '../erg/types';

export function simulateGame(opts: {
  seed: number;
  bots: BotKind[];                  // one per slot, up to MAX_ERGS (8)
  settings?: Partial<Settings>;
  fast?: boolean;
  maxMinutes?: number;
  bests?: Record<string, number>;   // personal bests from earlier games
  knownBaselines?: GameMachine['knownBaselines']; // warm-ups remembered from earlier games
}) {
  const rng = seededRng(opts.seed);
  const game = new GameMachine({ rng, fast: opts.fast, settings: opts.settings });
  game.recordTestRowers = true; // the simulator's bots stand in for real rowers
  if (opts.bests) game.bests = opts.bests;
  if (opts.knownBaselines) game.knownBaselines = opts.knownBaselines;
  const ergs = new ErgManager(game, rng);
  opts.bots.forEach((k, i) => game.setSlot((i + 1) as Slot, { mode: 'bot', botKind: k }));
  ergs.sync();

  const effects: Effect[] = [];
  let now = 1000;
  const stepMs = 100;
  const run = (ms: number) => {
    const end = now + ms;
    while (now < end) {
      now += stepMs;
      ergs.step(now);
      game.tick(now);
      effects.push(...game.drainEffects());
    }
  };

  game.tick(now);
  game.press('space'); // title -> lobby
  run(15000);          // bots row their 3 join strokes
  game.press('space'); // lobby -> settings
  const startedAtMs = now;
  game.press('space'); // settings -> game
  const limit = (opts.maxMinutes ?? 60) * 60000;
  let waited = 0;
  while (game.phase !== 'podium' && waited < limit) {
    run(1000);
    waited += 1000;
  }
  run(10000); // podium reveal
  return { game, effects, elapsedMs: waited, startedAtMs };
}
