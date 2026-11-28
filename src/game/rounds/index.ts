// Registry of round types. To add a new one: write a module like hitTheRate.ts and add it here.
import type { RoundType } from '../types';
import { createHitTheRate } from './hitTheRate';

export const ROUND_FACTORIES: Record<string, () => RoundType> = {
  hitTheRate: () => createHitTheRate(),
};

export function createRound(id: string): RoundType {
  const f = ROUND_FACTORIES[id] ?? ROUND_FACTORIES.hitTheRate;
  return f();
}
