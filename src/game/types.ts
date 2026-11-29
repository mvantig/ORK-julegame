// Shared types for the game engine. Pure TypeScript: no React, no browser APIs.

import type { Intent, Slot, StrokeEvent } from '../erg/types';
import type { LaneStatus } from './scoring';

/** Something the engine wants the outside world to do (play a sound, say a call). */
export type Effect =
  | { kind: 'sfx'; name: SfxName }
  | { kind: 'voice'; text: string; interrupt?: boolean }
  | { kind: 'music'; level: 'normal' | 'duck' | 'loud' | 'off' };

export type SfxName =
  | 'pop' | 'beep' | 'go' | 'bells' | 'whoosh' | 'drumroll' | 'fanfare' | 'cheer' | 'tick';

export interface Baseline {
  splitS500: number;
  powerW: number;
}

export interface RoundContext {
  slots: Slot[];                       // players taking part
  baselines: Record<number, Baseline>; // per slot (from warm-up in milestone 3; defaults for now)
  tolerance: number;                   // spm either side of the target
  closeBand: number;
  durationS: number;                   // already shortened if ?fast=1
  startMs: number;                     // the moment of GO
  rng: () => number;
  emit: (e: Effect) => void;
}

/** What one lane shows during a live round. Max 3 numbers on screen. */
export interface LaneView {
  rate?: number;
  paceS500?: number;
  powerW?: number;
  status: LaneStatus;
  badge?: string;          // short text, e.g. "Hit in 2.4 s"
  points?: number;         // points earned so far this round (fills the meter)
  /** Show split and watts? Only in rounds where they matter (Split Sniper, Chunk Club). Keeps lanes simple. */
  showPace?: boolean;
  /** The "tuner": where the player is compared to the target band. */
  gauge?: { value?: number; target: number; tolerance: number; closeBand: number };
}

export interface SlotRoundResult {
  points: number;          // final points for this round (incl. participation, excl. streak)
  hit: boolean;            // counts towards a streak
  reactionS: number | null;
  hitShare: number;        // 0..1
  strokes: number;
}

export interface RoundResult {
  roundId: string;
  perSlot: Record<number, SlotRoundResult>;
}

/** Every round type is one module implementing this interface. */
export interface RoundType {
  id: string;
  name: string;
  rule: string;
  icon: string;
  durationS: number;
  start(ctx: RoundContext): void;
  onStroke(e: StrokeEvent): void;
  onTick(nowMs: number): void;
  /** The big call text shown at the top ("RATE 22!"). */
  call(): string;
  liveView(slot: Slot): LaneView;
  /** What bots should do right now. */
  intent(): Intent;
  result(): RoundResult;
}
