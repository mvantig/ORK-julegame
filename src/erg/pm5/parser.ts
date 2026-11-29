// Turns raw PM5 Bluetooth packets (bytes) into plain numbers.
//
// Layouts come from Concept2's "PM CSAFE Communication Definition", Smart Bluetooth section,
// Table 14. Multi-byte numbers are little-endian: the first byte is the lowest ("Lo, Mid, Hi").
//
// Rules (spec section 7):
//  - Check the packet length before reading. A packet that is too short returns null.
//  - Ignore extra bytes at the end (newer firmware may add fields).
//  - Pace 0 or power 0 means "not rowing" and becomes undefined.

/** Read an unsigned little-endian number of 1-3 bytes. */
function u(dv: DataView, offset: number, bytes: 1 | 2 | 3): number {
  let v = 0;
  for (let i = 0; i < bytes; i++) v |= dv.getUint8(offset + i) << (8 * i);
  return v >>> 0;
}

const nonZero = (v: number) => (v === 0 ? undefined : v);

// ---------- 0x0031 General status (19 bytes) ----------
export interface GeneralStatus {
  elapsedS: number;
  distanceM: number;
  workoutType: number;
  intervalType: number;
  workoutState: number;
  rowingState: number;    // 0 inactive, 1 active
  strokeState: number;    // 0 waiting for min speed, 1 waiting to accelerate, 2 driving, 3 dwelling, 4 recovery
  totalWorkDistanceM: number;
  workoutDuration: number;
  workoutDurationType: number;
  dragFactor: number;
}
export function parseGeneralStatus(dv: DataView): GeneralStatus | null {
  if (dv.byteLength < 19) return null;
  return {
    elapsedS: u(dv, 0, 3) / 100,
    distanceM: u(dv, 3, 3) / 10,
    workoutType: u(dv, 6, 1),
    intervalType: u(dv, 7, 1),
    workoutState: u(dv, 8, 1),
    rowingState: u(dv, 9, 1),
    strokeState: u(dv, 10, 1),
    totalWorkDistanceM: u(dv, 11, 3),
    workoutDuration: u(dv, 14, 3),
    workoutDurationType: u(dv, 17, 1),
    dragFactor: u(dv, 18, 1),
  };
}

// ---------- 0x0032 Additional status 1 ----------
// Table 14 says 17 bytes, but its field list continues past byte 16 (Average Power Lo/Hi, then
// Erg Machine Type), so the tail is ambiguous. We only read bytes 0-15, which all versions agree on.
export interface AdditionalStatus1 {
  elapsedS: number;
  speedMps: number;
  strokeRate: number;        // spm, averaged by the PM5
  heartRate?: number;        // undefined when no belt (255)
  paceS500?: number;         // current pace, seconds per 500 m
  avgPaceS500?: number;
  restDistanceM: number;
  restTimeS: number;
}
export function parseAdditionalStatus1(dv: DataView): AdditionalStatus1 | null {
  if (dv.byteLength < 16) return null;
  const hr = u(dv, 6, 1);
  return {
    elapsedS: u(dv, 0, 3) / 100,
    speedMps: u(dv, 3, 2) / 1000,
    strokeRate: u(dv, 5, 1),
    heartRate: hr === 255 || hr === 0 ? undefined : hr,
    paceS500: nonZero(u(dv, 7, 2) / 100),
    avgPaceS500: nonZero(u(dv, 9, 2) / 100),
    restDistanceM: u(dv, 11, 2),
    restTimeS: u(dv, 13, 3) / 100,
  };
}

// ---------- 0x0033 Additional status 2 (20 bytes) ----------
export interface AdditionalStatus2 {
  elapsedS: number;
  intervalCount: number;
  avgPowerW?: number;
  totalCalories: number;
  splitAvgPaceS500?: number;
  splitAvgPowerW?: number;
  splitAvgCalories: number;
  lastSplitTimeS: number;
  lastSplitDistanceM: number;
}
export function parseAdditionalStatus2(dv: DataView): AdditionalStatus2 | null {
  if (dv.byteLength < 20) return null;
  return {
    elapsedS: u(dv, 0, 3) / 100,
    intervalCount: u(dv, 3, 1),
    avgPowerW: nonZero(u(dv, 4, 2)),
    totalCalories: u(dv, 6, 2),
    splitAvgPaceS500: nonZero(u(dv, 8, 2) / 100),
    splitAvgPowerW: nonZero(u(dv, 10, 2)),
    splitAvgCalories: u(dv, 12, 2),
    lastSplitTimeS: u(dv, 14, 3) / 10,
    lastSplitDistanceM: u(dv, 17, 3),
  };
}

// ---------- 0x0035 Stroke data (20 bytes), sent once per stroke ----------
export interface StrokeData {
  elapsedS: number;
  distanceM: number;
  driveLengthM: number;
  driveTimeS: number;
  recoveryTimeS: number;
  strokeDistanceM: number;
  peakDriveForceLbf: number;
  avgDriveForceLbf: number;
  workPerStrokeJ: number;
  strokeCount: number;
}
export function parseStrokeData(dv: DataView): StrokeData | null {
  if (dv.byteLength < 20) return null;
  return {
    elapsedS: u(dv, 0, 3) / 100,
    distanceM: u(dv, 3, 3) / 10,
    driveLengthM: u(dv, 6, 1) / 100,
    driveTimeS: u(dv, 7, 1) / 100,
    recoveryTimeS: u(dv, 8, 2) / 100,
    strokeDistanceM: u(dv, 10, 2) / 100,
    peakDriveForceLbf: u(dv, 12, 2) / 10,
    avgDriveForceLbf: u(dv, 14, 2) / 10,
    workPerStrokeJ: u(dv, 16, 2) / 10,
    strokeCount: u(dv, 18, 2),
  };
}

// ---------- 0x0036 Additional stroke data (18 bytes), sent once per stroke ----------
export interface AdditionalStrokeData {
  elapsedS: number;
  strokePowerW?: number;
  strokeCaloriesPerHr: number;
  strokeCount: number;
  projectedWorkTimeS: number;
  projectedWorkDistanceM: number;
}
export function parseAdditionalStrokeData(dv: DataView): AdditionalStrokeData | null {
  if (dv.byteLength < 15) return null; // the last 3 bytes (projected work other) are not used
  return {
    elapsedS: u(dv, 0, 3) / 100,
    strokePowerW: nonZero(u(dv, 3, 2)),
    strokeCaloriesPerHr: u(dv, 5, 2),
    strokeCount: u(dv, 7, 2),
    projectedWorkTimeS: u(dv, 9, 3),
    projectedWorkDistanceM: u(dv, 12, 3),
  };
}

/** Our own stroke rate from one stroke: 60 / (drive + recovery). Reacts within one stroke. */
export function instRateFrom(driveTimeS: number, recoveryTimeS: number): number | undefined {
  const cycle = driveTimeS + recoveryTimeS;
  if (cycle < 0.8 || cycle > 10) return undefined; // nonsense (or a very long pause)
  return 60 / cycle;
}

/** Helper for tests and replays: hex string ("0a 1b ...") to DataView. */
export function hexToDataView(hex: string): DataView {
  const clean = hex.replace(/[^0-9a-f]/gi, '');
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
  return new DataView(bytes.buffer);
}

export function dataViewToHex(dv: DataView): string {
  const out: string[] = [];
  for (let i = 0; i < dv.byteLength; i++) out.push(dv.getUint8(i).toString(16).padStart(2, '0'));
  return out.join(' ');
}
