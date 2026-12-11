// How the lanes (and the lobby tiles) are laid out for any number of ergs, so each one is as big as
// it can be and still readable from 2-3 metres:
//   1 erg: one big lane · 2: side by side · 3-4: 2 x 2 (or all in a row) · 5-6: 3 x 2 · 7-8: 4 x 2.
import type React from 'react';
import type { Slot } from '../erg/types';

export type LaneSize = 'big' | 'row' | 'compact';

export interface LaneLayout {
  cols: number;
  rows: number;
  /** big = roomy lanes; row = tall and narrow; compact = 5-8 small lanes (smaller text, same bar). */
  size: LaneSize;
}

export function laneLayout(count: number, layout: 'grid' | 'row'): LaneLayout {
  const n = Math.max(1, count);
  if (n === 1) return { cols: 1, rows: 1, size: 'big' };
  if (n === 2) return { cols: 2, rows: 1, size: 'big' };
  if (n <= 4) return layout === 'row' ? { cols: n, rows: 1, size: 'row' } : { cols: 2, rows: 2, size: 'big' };
  if (n <= 6) return { cols: 3, rows: 2, size: 'compact' };
  return { cols: 4, rows: 2, size: 'compact' };
}

/** Class and grid style for a .lanes or .tiles box. */
export function layoutProps(count: number, layout: 'grid' | 'row'): { className: string; style: React.CSSProperties } {
  const l = laneLayout(count, layout);
  return {
    className: `layout-${l.size} count-${Math.max(1, count)}`,
    style: { gridTemplateColumns: `repeat(${l.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${l.rows}, minmax(0, 1fr))` },
  };
}

/** The grid/row choice only matters for 3 or 4 ergs. */
export const layoutChoiceMatters = (count: number) => count === 3 || count === 4;

export interface GroupBox {
  slots: Slot[];
  label: string;
  /** The box's own grid; boxes sit side by side, each as wide as its number of columns. */
  cols: number;
  rows: number;
}

/**
 * Pairs and two-sided events: one box per group, side by side, so partners sit together.
 * Each box keeps the normal number of lane rows (2, or 1 for 3-4 ergs "all in a row"), so the
 * lanes stay about the size they would be without boxes. No boxes for one group (a whole crew).
 */
export function groupBoxes(
  groups: Slot[][] | undefined, active: Slot[], layout: 'grid' | 'row', label: (i: number) => string,
): GroupBox[] | undefined {
  const gs = (groups ?? []).map((g) => g.filter((s) => active.includes(s))).filter((g) => g.length > 0);
  if (gs.length < 2) return undefined;
  const rows = laneLayout(active.length, layout).rows;
  return gs.map((slots, i) => {
    const cols = Math.ceil(slots.length / rows);
    return { slots, label: label(i), cols, rows: Math.ceil(slots.length / cols) };
  });
}
