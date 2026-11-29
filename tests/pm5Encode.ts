// Test helper: builds PM5 packets byte by byte (little-endian), the way the monitor sends them.
export function le(v: number, bytes: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < bytes; i++) out.push((v >> (8 * i)) & 0xff);
  return out;
}
export const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join(' ');

export function generalStatus(o: { elapsedCs: number; distanceDm: number; strokeState?: number; drag?: number }) {
  return [
    ...le(o.elapsedCs, 3), ...le(o.distanceDm, 3),
    1, 0, 1, 1, o.strokeState ?? 2, // workout type, interval type, workout state, rowing state, stroke state
    ...le(1234, 3), ...le(0, 3), 0, o.drag ?? 120,
  ];
}
export function status1(o: { elapsedCs: number; rate: number; paceCs: number; hr?: number }) {
  return [
    ...le(o.elapsedCs, 3), ...le(4167, 2), o.rate, o.hr ?? 255,
    ...le(o.paceCs, 2), ...le(o.paceCs + 100, 2), ...le(0, 2), ...le(0, 3), 1,
  ];
}
export function stroke(o: { elapsedCs: number; driveCs: number; recCs: number; count: number }) {
  return [
    ...le(o.elapsedCs, 3), ...le(5000, 3), 140, o.driveCs, ...le(o.recCs, 2),
    ...le(1000, 2), ...le(2500, 2), ...le(1500, 2), ...le(3000, 2), ...le(o.count, 2),
  ];
}
export function stroke2(o: { elapsedCs: number; powerW: number; count: number }) {
  return [...le(o.elapsedCs, 3), ...le(o.powerW, 2), ...le(900, 2), ...le(o.count, 2), ...le(600, 3), ...le(2000, 3), ...le(0, 3)];
}
