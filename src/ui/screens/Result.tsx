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
      {h.result.groups && (
        <div className="result-groups">
          {h.result.groups.map((g) => (
            <span key={g.name} className={`result-group ${g.won ? 'won' : ''}`}>
              {g.won ? t.result.groupWon : ''} {g.name}: {g.members.map((m) => AVATAR_EMOJI[game.slotInfo(m).avatar]).join(' ')} {g.points}
            </span>
          ))}
        </div>
      )}
      <div className={`rows result ${order.length > 4 ? 'many' : ''}`}>
        {order.map((slot) => {
          const r = h.result.perSlot[slot];
          const p = game.slotInfo(slot);
          const bonus = h.streakBonus[slot] ?? 0;
          return (
            <div key={slot} className="row" style={colourVar(slot)}>
              <span className="avatar">{AVATAR_EMOJI[p.avatar]}</span>
              {/* For a pair: the person who rowed this objective earned these points. */}
              <span className="nm">{h.rowers?.[slot] ?? p.names}</span>
              <span className="info">
                {r.note ? <>{r.note}<br /></> : null}
                {r.reactionS !== null && h.roundId !== 'freeze'
                  ? <>{r.reactionS.toFixed(1)} s {t.result.reaction} · {Math.round(r.hitShare * 100)}% {t.result.hold}</>
                  : r.reactionS === null && !r.note && ['hitTheRate', 'pairRate'].includes(h.roundId) ? t.result.noHit
                  : r.reactionS === null && !r.note ? `${Math.round(r.hitShare * 100)}% ${t.result.hold}` : null}
                {r.teamPoints !== undefined && <><br />{t.result.team(r.teamPoints)}</>}
                {/* Alone: show the best to beat next time (when not just beaten). */}
                {order.length === 1 && h.bests?.[slot]?.prev !== undefined && !h.bests[slot].isNew && <><br />{t.result.best(h.bests[slot].prev!)}</>}
              </span>
              {h.bests?.[slot]?.isNew && <span className="best-tag">{t.result.newBest}</span>}
              <div className="bar"><div style={{ width: grow ? `${Math.min(100, ((r.points + bonus) / 1300) * 100)}%` : 0 }} /></div>
              <span className="gain">+{r.points + bonus}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
