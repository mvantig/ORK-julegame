import { useEffect, useState } from 'react';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { colourVar } from '../theme';
import { Avatar } from '../components/Avatar';
import { sharedPlaces } from '../../game/scoring';

/** Row height + gap, in vh. More than 4 players get slimmer rows so all fit on screen. */
const rowVh = (players: number) => (players > 4 ? 9.5 : 15);

export function Leaderboard({ game }: { game: GameMachine }) {
  const h = game.history[game.history.length - 1];
  // Draw rows at their OLD rank first, then move them to the NEW rank: the CSS transition animates it.
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setMoved(true), 400);
    return () => clearTimeout(id);
  }, []);
  if (!h) return null;
  const last = game.isLastObjective;
  const before = h.ranksBefore;
  const after = h.ranksAfter;
  const many = game.activeSlots.length > 4;
  const ROW_VH = rowVh(game.activeSlots.length);
  const prevTotals = game.history.length > 1 ? game.history[game.history.length - 2].totalsAfter : {};
  // The number shown: equal totals share a place (the rows still need one position each).
  const placeAfter = sharedPlaces(h.totalsAfter, game.activeSlots);
  const placeBefore = game.history.length > 1 ? sharedPlaces(prevTotals, game.activeSlots) : placeAfter;
  return (
    <div className="screen">
      <h1 className="heading">{t.leaderboard.heading}</h1>
      <div className={`rows board ${many ? 'many' : ''}`} style={{ height: `${game.activeSlots.length * ROW_VH}vh` }}>
        {game.activeSlots.map((slot) => {
          const p = game.slotInfo(slot);
          const rank = moved ? after[slot] : before[slot] ?? after[slot];
          const total = moved ? h.totalsAfter[slot] : prevTotals[slot] ?? 0;
          const streak = game.streaks[slot] ?? 0;
          return (
            <div key={slot} className="row" style={{ ...colourVar(slot), top: `${(rank - 1) * ROW_VH}vh` }}>
              <span className="rank">{moved ? placeAfter[slot] : placeBefore[slot]}</span>
              {/* Climbed this objective: a green arrow with the number of places. */}
              {moved && (before[slot] ?? rank) > rank && <span className="climb">▲{(before[slot] ?? rank) - rank}</span>}
              <span className="avatar"><Avatar id={p.avatar} /></span>
              <span className="nm">{p.names}</span>
              {streak >= 2 && <span className="streak">🔥 {t.leaderboard.streak(streak)}</span>}
              <span className="pts">{total}</span>
            </div>
          );
        })}
      </div>
      <div className="hint">{last ? t.leaderboard.final : t.leaderboard.next}</div>
    </div>
  );
}
