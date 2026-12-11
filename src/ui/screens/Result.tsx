import { useEffect, useState } from 'react';
import { playSfx } from '../../audio/sfx';
import type { Slot } from '../../erg/types';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { colourVar } from '../theme';
import { Avatar } from '../components/Avatar';

/** Counts a number up from 0 when the screen opens (the points "pour in"). */
function useCountUp(target: number, start: boolean, ms = 1100) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start) return;
    const t0 = performance.now();
    let id = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      setN(Math.round(target * (1 - (1 - k) ** 3)));
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [target, start, ms]);
  return n;
}

function Gain({ value, start }: { value: number; start: boolean }) {
  return <span className="gain">+{useCountUp(value, start)}</span>;
}

export function Result({ game }: { game: GameMachine }) {
  const h = game.history[game.history.length - 1];
  const [grow, setGrow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGrow(true), 50); // start the bars at 0 so they animate
    // A little pop as the counting finishes.
    const done = setTimeout(() => playSfx('pop'), 1200);
    return () => { clearTimeout(id); clearTimeout(done); };
  }, []);
  if (!h) return null;
  const order = [...game.activeSlots].sort((a, b) => (h.result.perSlot[b]?.points ?? 0) - (h.result.perSlot[a]?.points ?? 0));
  // Bars against the best score this time (at least 1000), so a double-points final never fills them all.
  const top = Math.max(1000, ...order.map((s) => (h.result.perSlot[s]?.points ?? 0) + (h.streakBonus[s] ?? 0)));
  return (
    <div className="screen">
      <div className="intro-round">{t.round.roundOf(h.index + 1, game.roundCount)}</div>
      <h1 className="heading">{t.result.heading}</h1>
      {h.double && <div className="bonus-badge small">{t.bonus.result}</div>}
      {h.skipped && <div className="bonus-badge small">{t.result.skipped}</div>}
      {h.result.groups && (
        <div className="result-groups">
          {h.result.groups.map((g) => (
            <span key={g.name} className={`result-group ${g.won ? 'won' : ''}`}>
              {g.won ? t.result.groupWon : ''} {g.name}: {g.members.map((m) => <Avatar key={m} id={game.slotInfo(m).avatar} className="inline" />)} {g.points}
            </span>
          ))}
        </div>
      )}
      {!!h.awards?.length && (
        <div className={`awards ${order.length > 4 ? 'many' : ''}`}>
          {h.awards.map((a, i) => (
            <div key={a.slot} className="award" style={{ ...colourVar(a.slot), animationDelay: `${1.3 + i * 0.5}s` }}>
              <span className="award-icon">{a.icon}</span>
              <span className="award-title">{a.title}</span>
              <span className="award-who"><Avatar id={game.slotInfo(a.slot as Slot).avatar} className="inline" /> {h.rowers?.[a.slot] ?? game.slotInfo(a.slot as Slot).names}</span>
              <span className="award-detail">{a.detail}</span>
            </div>
          ))}
        </div>
      )}
      <div className={`rows result ${order.length > 4 ? 'many' : ''} ${h.awards?.length ? 'with-awards' : ''}`}>
        {order.map((slot) => {
          const r = h.result.perSlot[slot];
          const p = game.slotInfo(slot);
          const bonus = h.streakBonus[slot] ?? 0;
          return (
            <div key={slot} className="row" style={colourVar(slot)}>
              <span className="avatar"><Avatar id={p.avatar} /></span>
              {/* For a pair: the person who rowed this objective earned these points. */}
              <span className="nm">{h.rowers?.[slot] ?? p.names}</span>
              <span className="info">
                {/* The erg lost its connection during this event: say so, so nobody wonders about a low score. */}
                {h.dropped?.includes(slot) && <><span className="dropped-tag">📡 {t.result.dropped}</span><br /></>}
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
              <div className="bar"><div style={{ width: grow ? `${Math.min(100, ((r.points + bonus) / top) * 100)}%` : 0 }} /></div>
              <Gain value={r.points + bonus} start={grow} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
