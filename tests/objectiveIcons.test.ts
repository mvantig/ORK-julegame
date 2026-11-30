import { describe, expect, it } from 'vitest';
import { OBJECTIVES } from '../src/game/rounds';
import { hasObjectiveArt } from '../src/ui/components/ObjectiveIcon';

describe('objective pictures', () => {
  it('every objective and the sleigh break has a drawn picture', () => {
    expect(OBJECTIVES.filter((o) => !hasObjectiveArt(o.id)).map((o) => o.id)).toEqual([]);
    expect(hasObjectiveArt('sleigh')).toBe(true);
  });
});
