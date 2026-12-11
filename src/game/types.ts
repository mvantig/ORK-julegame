// Shared types for the game engine. Pure TypeScript: no React, no browser APIs.

import type { Intent, Slot, StrokeEvent } from '../erg/types';
import type { LaneStatus } from './scoring';

/** Something the engine wants the outside world to do (play a sound, say a call). */
export type Effect =
  | { kind: 'sfx'; name: SfxName }
  | { kind: 'voice'; text: string; interrupt?: boolean }
  | { kind: 'music'; level: 'normal' | 'duck' | 'loud' | 'off' };

export type SfxName =
  | 'pop' | 'beep' | 'go' | 'bells' | 'whoosh' | 'drumroll' | 'fanfare' | 'cheer' | 'cheerBig' | 'cheerCup' | 'run3' | 'run5' | 'run10' | 'tick' | 'chime' | 'whistle' | 'sync'
  // One sound per objective transition, timed to its animation (styles.css, "Transitions").
  | 'trSleigh' | 'trSnow' | 'trGift' | 'trStripes' | 'trFinal';

/**
 * One person's "normal" stroke, measured in the warm-up (median of their strokes).
 * Objectives that use power, split or technique compare each rower to their OWN baseline,
 * so a beginner can beat a strong rower.
 */
export interface Baseline {
  splitS500: number;
  powerW: number;
  rate: number;
  driveLengthM: number;
  strokeDistanceM: number;
  peakForceLbf: number;
  ratio: number;           // recovery time / drive time
  measured: boolean;       // false = default numbers (no warm-up strokes)
}

/** How an objective is scored: each on their own, the whole crew, two pairs, or head to head. */
export type ScoreMode = 'solo' | 'team' | 'pairs' | 'versus';
export type Effort = 'easy' | 'medium' | 'hard';
export type ObjectiveLength = 'short' | 'normal' | 'long';

export interface RoundContext {
  slots: Slot[];                       // players taking part
  baselines: Record<number, Baseline>; // per slot: the person rowing on it right now
  tolerance: number;                   // spm either side of the target
  closeBand: number;
  durationS: number;                   // already shortened if ?fast=1
  /** durationS / the normal duration: rounds with an inner timetable scale it by this (fast mode). */
  timeScale: number;
  startMs: number;                     // the moment of GO
  /** Who plays with whom (team: everyone; pairs: the pairs; Tug of War: the two sides). */
  groups?: Slot[][];
  rng: () => number;
  emit: (e: Effect) => void;
}

/** What kind of number a lane's tuner shows. Each kind has its own UP/DOWN words. */
export type GaugeKind = 'rate' | 'split' | 'pressure' | 'ratio' | 'distance' | 'timing' | 'drive' | 'pause';

export interface Gauge {
  kind: GaugeKind;
  value?: number;
  target: number;
  tolerance: number;
  closeBand: number;
  /** How far either side of the target the bar reaches. */
  span: number;
  /** "At least the target" (e.g. power ≥ 115%): anything better than the band is also on target.
   *  For a split, better means faster (a lower number). */
  atLeast?: boolean;
  /** "At most the target" (Elf Cookie Dash LOW: easier than a split): anything easier is also on target. */
  atMost?: boolean;
  /** Text on the target mark. Default: the target number. */
  label?: string;
}

/** What one lane shows during a live round. Design rule: one big thing + one tuner per lane. */
export interface LaneView {
  rate?: number;
  paceS500?: number;
  powerW?: number;
  status: LaneStatus;
  badge?: string;          // short text, e.g. "Hit in 2.4 s"
  points?: number;         // points earned so far this round (fills the meter)
  /** Show split and watts? Only in rounds where they matter. Keeps lanes simple. */
  showPace?: boolean;
  /** Replace the big rate number: a split (Split Sniper) or a word (Chunk Club). */
  big?: { kind: 'split'; value?: number } | { kind: 'text'; text: string; sub?: string };
  /** The "tuner": where the player is compared to the target band. */
  gauge?: Gauge;
}

/** Extra picture for the whole screen, under the call (at most one per objective). */
export type RoundVisual =
  | { kind: 'ghost'; phase: number }   // phase 0..1 through the ghost's stroke (0 = catch)
  | { kind: 'freeze'; frozen: boolean }
  | { kind: 'quiz'; question: string; answers: { text: string; rate: number }[]; reveal: number | null }
  /** Tug of War: the cracker on the rope, -1 (left side wins) to 1 (right side wins). */
  | { kind: 'tug'; pos: number; left: string; right: string; snapped?: 'left' | 'right' }
  /** Snowball Sleigh: how far the crew's snowball has rolled towards Santa's sleigh (0 to 1). */
  | { kind: 'snowball'; progress: number }
  /** Micro Mayhem: the shouted word's hint and its burning fuse (1 = full time left, 0 = burnt out). */
  | { kind: 'micro'; word: string; hint: string; fuse: number; n: number; boss: boolean; team: boolean; lights?: number }
  /** Reindeer Derby: each sleigh's way along the course (0 = start, 1 = flag), and Rudolph's pace sleigh. */
  | { kind: 'derby'; sleighs: { slot: Slot; pos: number; place: number; finished: boolean }[]; rudolph: number; sprint: boolean }
  /** Snowball Throw: the latest snowballs on the target. x, y from -1 to 1 (y > 0 = too hard, < 0 = too soft). */
  | { kind: 'throw'; level: string; throws: { slot: Slot; x: number; y: number; ring: number; id: number }[] }
  /** Elf Cookie Dash: each elf's height (0 low, 1 mid, 2 high) and the cookies and coal coming
   *  (x = 1 far right, 0 = at the elves). */
  | { kind: 'cookies'; elves: { slot: Slot; h: number; munch: 'cookie' | 'coal' | null; cookies: number }[]; items: { id: number; x: number; h: number; coal: boolean }[] }

export interface SlotRoundResult {
  points: number;          // final points for this round (incl. participation and team share, excl. streak)
  hit: boolean;            // counts towards a streak
  reactionS: number | null;
  hitShare: number;        // 0..1
  strokes: number;
  /** Team / pairs objectives: the points that came from the group (already inside points). */
  teamPoints?: number;
  /** Short note for the result screen, e.g. "1st on 2 freezes". */
  note?: string;
}

export interface GroupResult {
  name: string;            // "Crew", "Pair A"
  members: Slot[];
  points: number;          // the group's score (average of its members' own scores)
  won?: boolean;
}

export interface RoundResult {
  roundId: string;
  perSlot: Record<number, SlotRoundResult>;
  groups?: GroupResult[];
}

/** Every round type is one module implementing this interface. */
export interface RoundType {
  id: string;
  name: string;
  rule: string;
  icon: string;
  durationS: number;
  mode: ScoreMode;
  start(ctx: RoundContext): void;
  onStroke(e: StrokeEvent): void;
  onTick(nowMs: number): void;
  /** The big call text shown at the top ("RATE 22!"). */
  call(): string;
  liveView(slot: Slot): LaneView;
  /** What bots on this slot should do right now. */
  intent(slot: Slot): Intent;
  result(): RoundResult;
  /** Optional: end the round early (e.g. everyone finished their strokes). */
  done?(): boolean;
  visual?(): RoundVisual | undefined;
}

/** Options every round factory receives. */
export interface RoundOptions {
  length: ObjectiveLength;
}
