// A tall meter at the side of each lane that fills up as the player scores this round,
// with a "+N" that pops up every time points are added.
import { useEffect, useRef, useState } from 'react';

const MAX = 1000;

/** best: rowing alone, a gold line at your personal best on this objective (the score to beat). */
export function PointsMeter({ points, best }: { points: number; best?: number }) {
  const prev = useRef(points);
  const [pops, setPops] = useState<{ id: number; n: number }[]>([]);
  useEffect(() => {
    const gained = points - prev.current;
    prev.current = points;
    if (gained >= 20) {
      // Show "+N" for jumps of 20 or more (small creeping increases would be noise).
      const id = Date.now() + Math.random();
      setPops((p) => [...p.slice(-2), { id, n: gained }]);
      setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1200);
    }
  }, [points]);
  const pct = Math.min(100, (points / MAX) * 100);
  return (
    <div className="meter">
      <div className="meter-num">{points}</div>
      <div className="meter-track">
        <div className="meter-fill" style={{ height: `${pct}%` }} />
        {[250, 500, 750].map((m) => <div key={m} className="meter-tick" style={{ bottom: `${(m / MAX) * 100}%` }} />)}
        {best !== undefined && best > 0 && (
          <div className={`meter-best ${points > best ? 'beaten' : ''}`} style={{ bottom: `${Math.min(100, (best / MAX) * 100)}%` }}><span>🏆</span></div>
        )}
      </div>
      {pops.map((p) => <div key={p.id} className="meter-pop">+{p.n}</div>)}
    </div>
  );
}
