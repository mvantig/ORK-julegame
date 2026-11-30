// Points during a live objective.
// - LanePoints: the lane's total in big gold numbers next to the name, plus a big "+N" that floats up
//   over the lane every time points land, so rowers can see from the erg that they are scoring.
// - PointsMeter: rowing alone only, a tall meter at the side with a gold line at your personal best.
import { useEffect, useRef, useState } from 'react';

const MAX = 1000;

/** Small creeping increases would be noise: only jumps of this size or more get a "+N". */
const POP_MIN = 20;

/** The lane's points this round (in the lane head). */
export function LanePoints({ points }: { points: number }) {
  return <span className="lane-points">{points}</span>;
}

/** The "+N" that floats up over the lane whenever points are added. */
export function PointsPop({ points }: { points: number }) {
  const prev = useRef(points);
  const [pops, setPops] = useState<{ id: number; n: number }[]>([]);
  useEffect(() => {
    const gained = points - prev.current;
    prev.current = points;
    if (gained >= POP_MIN) {
      const id = Date.now() + Math.random();
      setPops((p) => [...p.slice(-1), { id, n: gained }]);
      setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1300);
    }
  }, [points]);
  return <>{pops.map((p) => <div key={p.id} className="lane-pop">+{p.n}</div>)}</>;
}

/** best: rowing alone, a gold line on the meter at your personal best on this objective (the score to beat). */
export function PointsMeter({ points, best }: { points: number; best?: number }) {
  const pct = Math.min(100, (points / MAX) * 100);
  return (
    <div className="meter">
      <div className="meter-track">
        <div className="meter-fill" style={{ height: `${pct}%` }} />
        {[250, 500, 750].map((m) => <div key={m} className="meter-tick" style={{ bottom: `${(m / MAX) * 100}%` }} />)}
        {best !== undefined && best > 0 && (
          <div className={`meter-best ${points > best ? 'beaten' : ''}`} style={{ bottom: `${Math.min(100, (best / MAX) * 100)}%` }}><span>🏆</span></div>
        )}
      </div>
    </div>
  );
}
