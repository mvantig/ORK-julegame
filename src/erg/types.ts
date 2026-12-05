// The erg layer: one interface, several implementations (simulated now, real PM5 in milestone 2).
// The game logic only ever sees ErgSample and StrokeEvent, never Bluetooth bytes.

/** The most ergs one game can have. Set by the laptop's Bluetooth and by what stays readable on screen. */
export const MAX_ERGS = 8;
export type Slot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const SLOTS: Slot[] = [1, 2, 3, 4, 5, 6, 7, 8];

/** Normalised status update, emitted every ~500 ms. */
export interface ErgSample {
  slot: Slot;
  t: number;              // performance.now() ms when received
  elapsedS: number;       // erg elapsed time (s)
  distanceM: number;
  strokeRate: number;     // spm as reported by the monitor (averaged, lags 2-3 strokes)
  instRate?: number;      // our own rate from the last stroke: 60 / (drive + recovery)
  paceS500?: number;      // current split, seconds per 500 m
  strokePowerW?: number;
  strokeCount?: number;
  strokeState?: number;
  heartRate?: number;
  /** Damper setting as the PM5 measures it (higher = heavier). Lets the lobby warn when ergs differ a lot. */
  dragFactor?: number;
}

/** Fires once per stroke. */
export interface StrokeEvent {
  slot: Slot;
  t: number;
  strokeCount: number;
  driveTimeS: number;
  recoveryTimeS: number;
  powerW: number;
  /**
   * The split for this stroke, and the one split events score. On a real PM5 it is the split the monitor
   * shows when the stroke is reported (its status packet), so it matches the rower's own screen; only
   * without a status packet is it worked out from the stroke's power. The lanes show this same value.
   */
  paceS500: number;
  instRate: number;
  /** The monitor's own averaged rate at the time of the stroke (lags 2-3 strokes). Real PM5 only. */
  monitorRate?: number;
  // Extra per-stroke values from the PM5 (packet 0x0035). Used by technique objectives and baselines.
  driveLengthM?: number;     // how far the handle travelled in the drive
  strokeDistanceM?: number;  // distance the "boat" moved during this stroke
  peakForceLbf?: number;     // peak handle force (pounds-force, as the PM5 sends it)
  avgForceLbf?: number;
  workJ?: number;            // work done in this stroke (joules)
  /** Best guess of the moment of the catch (ms), for checking whether rowers are in time with each other. */
  catchT?: number;
}

export type ErgStatus = 'disconnected' | 'connecting' | 'connected' | 'lost';

export interface ErgAdapter {
  connect(): Promise<void>;
  disconnect(): void;
  onSample(cb: (s: ErgSample) => void): void;
  onStroke(cb: (e: StrokeEvent) => void): void;
  status: ErgStatus;
  label: string;
}

/**
 * What the current round wants rowers to do. Bots read this to "follow the call".
 * Real rowers hear it from the voice and the screen instead.
 */
export interface Intent {
  targetRate?: number;
  easy?: boolean;
  /** Pressure as a share of the rower's own normal power: 0.5 light, 0.75 half, 1.05 full, 1.15 strong. */
  pressure?: number;
  /** Wanted recovery time divided by drive time (2 = "slow slide"). */
  ratio?: number;
  /** Pause at hands away (adds about 2 s to the recovery). */
  pause?: boolean;
  /** Reach further: a longer drive (Micro Mayhem "Long!"). */
  reach?: boolean;
  /** Quick hands: a faster, sharper drive (Micro Mayhem "Quick!"). */
  quick?: boolean;
  /** Row on a beat: start each stroke (the catch) on the beat, every periodMs from firstMs. */
  beat?: { firstMs: number; periodMs: number };
}
