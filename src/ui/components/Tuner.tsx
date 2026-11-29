// The "tuner": a horizontal bar around the target. Green band = on target, amber = close,
// grey = off. A needle shows where the player is, with a big hint: UP / DOWN / HOLD.
import { t } from '../../i18n';
import type { LaneView } from '../../game/types';

const SPAN = 5; // spm shown either side of the target

export function Tuner({ gauge }: { gauge: NonNullable<LaneView['gauge']> }) {
  const { value, target, tolerance, closeBand } = gauge;
  const pct = (x: number) => ((Math.max(-SPAN, Math.min(SPAN, x - target)) + SPAN) / (2 * SPAN)) * 100;
  const green = [pct(target - tolerance), pct(target + tolerance)];
  const amber = [pct(target - tolerance - closeBand), pct(target + tolerance + closeBand)];
  let hint = '';
  let cls = 'idle';
  if (value !== undefined) {
    const d = value - target;
    if (Math.abs(d) <= tolerance + 1e-9) { hint = t.tuner.hold; cls = 'on'; }
    else if (d < 0) { hint = t.tuner.up(Math.round(-d)); cls = Math.abs(d) <= tolerance + closeBand ? 'close' : 'off'; }
    else { hint = t.tuner.down(Math.round(d)); cls = Math.abs(d) <= tolerance + closeBand ? 'close' : 'off'; }
  }
  return (
    <div className={`tuner tuner-${cls}`}>
      <div className="tuner-hint">{hint || ' '}</div>
      <div className="tuner-bar">
        <div className="tuner-amber" style={{ left: `${amber[0]}%`, width: `${amber[1] - amber[0]}%` }} />
        <div className="tuner-green" style={{ left: `${green[0]}%`, width: `${Math.max(1.5, green[1] - green[0])}%` }} />
        <div className="tuner-target" style={{ left: '50%' }}>{target}</div>
        {value !== undefined && <div className="tuner-needle" style={{ left: `${pct(value)}%` }} />}
      </div>
      <div className="tuner-scale"><span>{t.tuner.slow}</span><span>{t.tuner.fast}</span></div>
    </div>
  );
}
