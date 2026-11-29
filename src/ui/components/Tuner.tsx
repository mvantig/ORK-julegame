// The "tuner": a horizontal bar around the target. Green band = on target, amber = close,
// grey = off. A needle shows where the player is, with a big hint: UP / DOWN / HOLD.
// Works for any target: rate, split (lower = faster, so the bar is flipped: right = faster),
// pressure (% of your own power) and ratio (slow slide).
import { t } from '../../i18n';
import type { Gauge } from '../../game/types';

/** The big word above the bar. Exported for tests. */
export function tunerHint(g: Gauge): { hint: string; cls: 'on' | 'close' | 'off' | 'idle' } {
  const { value, target, tolerance, closeBand, kind, atLeast } = g;
  if (value === undefined) return { hint: '', cls: 'idle' };
  const d = value - target;
  const onTarget = Math.abs(d) <= tolerance + 1e-9 || (atLeast && d >= 0);
  if (onTarget) return { hint: kind === 'ratio' ? t.tunerHints.ratio.ok : t.tuner.hold, cls: 'on' };
  const cls = Math.abs(d) <= tolerance + closeBand + 1e-9 ? 'close' : 'off';
  const n = Math.round(Math.abs(d));
  switch (kind) {
    case 'split': return { hint: d > 0 ? t.tunerHints.split.faster : t.tunerHints.split.easier, cls };
    case 'pressure': return { hint: d < 0 ? t.tunerHints.pressure.harder : t.tunerHints.pressure.lighter, cls };
    case 'ratio': return { hint: t.tunerHints.ratio.slower, cls };
    default: return { hint: d < 0 ? t.tuner.up(n) : t.tuner.down(n), cls };
  }
}

export function Tuner({ gauge }: { gauge: Gauge }) {
  const { value, target, tolerance, closeBand, span, atLeast, kind } = gauge;
  // Split: a lower number is faster, so flip the bar to keep "right = more effort".
  const flip = kind === 'split' ? -1 : 1;
  const pct = (x: number) => ((Math.max(-span, Math.min(span, (x - target) * flip)) + span) / (2 * span)) * 100;
  const lo = (x: number) => Math.min(pct(target - x), pct(target + x));
  const hi = (x: number) => (atLeast ? 100 : Math.max(pct(target - x), pct(target + x)));
  const green = [lo(tolerance), hi(tolerance)];
  const amber = [lo(tolerance + closeBand), hi(tolerance + closeBand)];
  const { hint, cls } = tunerHint(gauge);
  const label = gauge.label ?? (kind === 'split' ? fmtSplit(target) : String(target));
  return (
    <div className={`tuner tuner-${cls}`}>
      <div className="tuner-hint">{hint || ' '}</div>
      <div className="tuner-bar">
        <div className="tuner-amber" style={{ left: `${amber[0]}%`, width: `${amber[1] - amber[0]}%` }} />
        <div className="tuner-green" style={{ left: `${green[0]}%`, width: `${Math.max(1.5, green[1] - green[0])}%` }} />
        <div className="tuner-target" style={{ left: `${(pct(target) + (atLeast ? (100 - pct(target)) / 2 : 0))}%` }}>{label}</div>
        {value !== undefined && <div className="tuner-needle" style={{ left: `${pct(value)}%` }} />}
      </div>
    </div>
  );
}

function fmtSplit(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(0).padStart(2, '0')}`;
}
