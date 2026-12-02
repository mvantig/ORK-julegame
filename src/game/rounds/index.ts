// The list of objectives the game can play. Each entry is a round type plus its labels:
// scoring mode (solo / team / pairs / versus), effort (easy / medium / hard) and theme pack.
// Some entries are the same round played another way, e.g. Ghost Crew = Ghost Rhythm as a team.
// To add a new objective: write a module like hitTheRate.ts and add an entry here.

import { t } from '../../i18n';
import type { Effort, ObjectiveLength, RoundOptions, RoundType, ScoreMode } from '../types';
import { createChunkClub } from './chunkClub';
import { createFreeze } from './freeze';
import { createGhostRhythm } from './ghostRhythm';
import { createHitTheRate } from './hitTheRate';
import { createRateLadder } from './rateLadder';
import { createSplitSniper } from './splitSniper';
import { createPressureLadder } from './pressureLadder';
import { createRatioMaster, createSleighGlide } from './technique';
import { createBlindRate } from './blindRate';
import { createUpTwo } from './upTwo';
import { createHoldTheLine } from './holdTheLine';
import { createSteadySleigh } from './steadySleigh';
import { createQuizRow } from './quizRow';
import { createTugOfWar } from './tugOfWar';
import { createKingOfTheHill } from './kingOfTheHill';
import { createPowerTenPairs } from './powerTenPairs';
import { createSnowballSleigh } from './snowballSleigh';
import { createPauseDrill } from './pauseDrill';
import { createMicroMayhem } from './microMayhem';
import { createReindeerDerby } from './reindeerDerby';
import { createSnowballThrow } from './snowballThrow';
import { createCookieDash } from './cookieDash';

export type Pack = 'rate' | 'pressure' | 'technique' | 'crew' | 'quick';

export interface ObjectiveEntry {
  id: string;
  make: (o: Partial<RoundOptions>) => RoundType;
  mode: ScoreMode;
  effort: Effort;
  pack: Pack;
  /** A big party moment: random sessions like to end on one of these. */
  party?: boolean;
  /** Smallest number of players it makes sense with. */
  minPlayers: number;
  /** Versus in two sides (Tug of War): the planner splits the players into two groups. */
  sides?: boolean;
  /** For variants: name, rule and icon instead of the round's own. */
  name?: string;
  rule?: string;
  icon?: string;
}

export const OBJECTIVES: ObjectiveEntry[] = [
  { id: 'hitTheRate', make: createHitTheRate, mode: 'solo', effort: 'easy', pack: 'rate', minPlayers: 1 },
  { id: 'rateLadder', make: createRateLadder, mode: 'solo', effort: 'medium', pack: 'rate', minPlayers: 1 },
  { id: 'splitSniper', make: createSplitSniper, mode: 'solo', effort: 'medium', pack: 'pressure', minPlayers: 1 },
  { id: 'freeze', make: createFreeze, mode: 'versus', effort: 'easy', pack: 'pressure', party: true, minPlayers: 2 },
  { id: 'ghostRhythm', make: createGhostRhythm, mode: 'solo', effort: 'easy', pack: 'rate', minPlayers: 1 },
  { id: 'chunkClub', make: createChunkClub, mode: 'solo', effort: 'hard', pack: 'technique', minPlayers: 1 },
  // Step 2: more objectives, all scored against the call or your own warm-up.
  { id: 'pressureLadder', make: createPressureLadder, mode: 'solo', effort: 'medium', pack: 'pressure', minPlayers: 1 },
  { id: 'upTwo', make: createUpTwo, mode: 'solo', effort: 'medium', pack: 'rate', minPlayers: 1 },
  { id: 'quizRow', make: createQuizRow, mode: 'solo', effort: 'medium', pack: 'rate', party: true, minPlayers: 1 },
  { id: 'blindRate', make: createBlindRate, mode: 'solo', effort: 'easy', pack: 'rate', minPlayers: 1 },
  { id: 'ratioMaster', make: createRatioMaster, mode: 'solo', effort: 'easy', pack: 'technique', minPlayers: 1 },
  { id: 'sleighGlide', make: createSleighGlide, mode: 'solo', effort: 'easy', pack: 'technique', minPlayers: 1 },
  { id: 'holdTheLine', make: createHoldTheLine, mode: 'solo', effort: 'hard', pack: 'pressure', minPlayers: 1 },
  { id: 'steadySleigh', make: createSteadySleigh, mode: 'versus', effort: 'easy', pack: 'technique', minPlayers: 2 },
  // Step 3: head to head and crew objectives.
  { id: 'tugOfWar', make: createTugOfWar, mode: 'versus', effort: 'medium', pack: 'crew', party: true, minPlayers: 2, sides: true },
  { id: 'kingOfTheHill', make: createKingOfTheHill, mode: 'versus', effort: 'medium', pack: 'rate', party: true, minPlayers: 2 },
  { id: 'powerTenPairs', make: createPowerTenPairs, mode: 'pairs', effort: 'hard', pack: 'pressure', minPlayers: 4 },
  { id: 'snowballSleigh', make: createSnowballSleigh, mode: 'team', effort: 'hard', pack: 'pressure', minPlayers: 2 },
  { id: 'pauseDrill', make: createPauseDrill, mode: 'team', effort: 'easy', pack: 'technique', minPlayers: 2 },
  // Step 4: Micro Mayhem, the quick-fire party round.
  { id: 'microMayhem', make: createMicroMayhem, mode: 'solo', effort: 'medium', pack: 'technique', party: true, minPlayers: 1 },
  // Quick games: 1-minute events after the PM5's own games (boat race, darts, fish). Every point counts.
  { id: 'reindeerDerby', make: createReindeerDerby, mode: 'versus', effort: 'hard', pack: 'quick', party: true, minPlayers: 1 },
  { id: 'snowballThrow', make: createSnowballThrow, mode: 'solo', effort: 'easy', pack: 'quick', minPlayers: 1 },
  { id: 'cookieDash', make: createCookieDash, mode: 'solo', effort: 'medium', pack: 'quick', minPlayers: 1 },
  // Variants: the same rounds, scored together.
  {
    id: 'ghostCrew', make: createGhostRhythm, mode: 'team', effort: 'easy', pack: 'crew', party: true, minPlayers: 2,
    name: t.ghostCrew.name, rule: t.ghostCrew.rule, icon: '👻',
  },
  {
    id: 'pairRate', make: createHitTheRate, mode: 'pairs', effort: 'easy', pack: 'crew', minPlayers: 4,
    name: t.pairRate.name, rule: t.pairRate.rule, icon: '🤝',
  },
  {
    id: 'pairLadder', make: createRateLadder, mode: 'pairs', effort: 'medium', pack: 'crew', minPlayers: 4,
    name: t.pairLadder.name, rule: t.pairLadder.rule, icon: '🪜',
  },
];

export const objective = (id: string): ObjectiveEntry | undefined => OBJECTIVES.find((o) => o.id === id);

/** Build a fresh round for an objective, with its labels applied. Unknown ids fall back to Hit the Rate. */
export function createRound(id: string, length: ObjectiveLength = 'normal'): RoundType {
  const entry = objective(id) ?? OBJECTIVES[0];
  const r = entry.make({ length });
  r.id = entry.id;
  r.mode = entry.mode;
  if (entry.name) r.name = entry.name;
  if (entry.rule) r.rule = entry.rule;
  if (entry.icon) r.icon = entry.icon;
  return r;
}

/** Icon for a scoring mode, shown on the intro card. */
export const MODE_ICON: Record<ScoreMode, string> = { solo: '🚣', team: '🚣🚣🚣🚣', pairs: '🚣🚣 v 🚣🚣', versus: '⚔️' };
