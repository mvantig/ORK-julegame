import { useEffect, useState } from 'react';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { AVATAR_EMOJI, colourVar } from '../theme';

export function Result({ game }: { game: GameMachine }) {
  const h = game.history[game.history.length - 1];
  const [grow, setGrow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGrow(true), 50); // start the bars at 0 so they animate
    return () => clearTimeout(id);
  }, []);
  if (!h) return null;
  const order = [...game.activeSlots].sort((a, b) => (h.result.perSlot[b]?.points ?? 0) - (h.result.perSlot[a]?.points ?? 0));
  return (
    <div className="screen">
      <h1 className="heading">{t.result.heading}</h1>
      <div className="rows result">
        {order.map((slot) => {
          const r = h.result.perSlot[slot];
          const p = game.slotInfo(slot);
          const bonus = h.streakBonus[slot] ?? 0;
          return (
            <div key={slot} className="row" style={colourVar(slot)}>
              <span className="avatar">{AVATAR_EMOJI[p.avatar]}</span>
              <span className="nm">{p.names}</span>
              <span className="info">
                {r.reactionS !== null
                  ? <>{r.reactionS.toFixed(1)} s {t.result.reaction}<br />{Math.round(r.hitShare * 100)}% {t.result.hold}</>
                  : t.result.noHit}
              </span>
              <div className="bar"><div style={{ width: grow ? `${Math.min(100, ((r.points + bonus) / 1300) * 100)}%` : 0 }} /></div>
              <span className="gain">+{r.points + bonus}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
