// The tuner's verdict for a gauge: the big hint word (UP / DOWN / HOLD) and its colour class.
// Pure, so rounds can use it to colour lanes the same way as the bar. Shown by ui/components/Tuner.tsx.
import { t } from '../i18n';
import type { Gauge } from './types';

/** The big word above the bar. Exported for tests. */
export function tunerHint(g: Gauge): { hint: string; cls: 'on' | 'close' | 'off' | 'idle' } {
  const { value, target, tolerance, closeBand, kind, atLeast, atMost } = g;
  if (value === undefined) return { hint: '', cls: 'idle' };
  const d = value - target;
  // "Better" is a higher number, except for a split, where faster (lower) is better.
  const better = kind === 'split' ? -d : d;
  const onTarget = Math.abs(d) <= tolerance + 1e-9 || (atLeast && better >= 0) || (atMost && better <= 0);
  if (onTarget) return { hint: kind === 'ratio' ? t.tunerHints.ratio.ok : t.tuner.hold, cls: 'on' };
  const cls = Math.abs(d) <= tolerance + closeBand + 1e-9 ? 'close' : 'off';
  const n = Math.round(Math.abs(d));
  switch (kind) {
    case 'split': return { hint: d > 0 ? t.tunerHints.split.faster : t.tunerHints.split.easier, cls };
    case 'pressure': return { hint: d < 0 ? t.tunerHints.pressure.harder : t.tunerHints.pressure.lighter, cls };
    case 'ratio': return { hint: t.tunerHints.ratio.slower, cls };
    case 'timing': return { hint: d < 0 ? t.tunerHints.timing.early : t.tunerHints.timing.late, cls };
    case 'drive': return { hint: t.tunerHints.drive.quicker, cls };
    case 'pause': return { hint: t.tunerHints.pause.longer, cls };
    case 'distance': return { hint: d < 0 ? t.tunerHints.distance.further : t.tunerHints.distance.ok, cls };
    default: return { hint: d < 0 ? t.tuner.up(n) : t.tuner.down(n), cls };
  }
}

