// The "tuner": a horizontal bar around the target. Green band = on target, amber = close,
// grey = off. A needle shows where the player is, with a big hint: UP / DOWN / HOLD.
// Works for any target: rate, split (lower = faster, so the bar is flipped: right = faster),
// pressure (% of your own power), ratio (slow slide) and distance (% of your normal glide).
import type { Gauge } from '../../game/types';
import { tunerHint } from '../../game/gauge';

export { tunerHint };

export function Tuner({ gauge }: { gauge: Gauge }) {
  const { value, target, tolerance, closeBand, span, atLeast, atMost, kind } = gauge;
  // Split: a lower number is faster, so flip the bar to keep "right = more effort".
  const flip = kind === 'split' ? -1 : 1;
  const pct = (x: number) => ((Math.max(-span, Math.min(span, (x - target) * flip)) + span) / (2 * span)) * 100;
  const lo = (x: number) => (atMost ? 0 : Math.min(pct(target - x), pct(target + x)));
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
        <div className="tuner-target" style={{ left: `${atMost ? pct(target) / 2 : pct(target) + (atLeast ? (100 - pct(target)) / 2 : 0)}%` }}>{label}</div>
        {value !== undefined && <div className="tuner-needle" style={{ left: `${pct(value)}%` }} />}
      </div>
    </div>
  );
}

function fmtSplit(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(0).padStart(2, '0')}`;
}
