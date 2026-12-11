import { useEffect, useState } from 'react';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { colourVar } from '../theme';
import { Avatar } from '../components/Avatar';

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
  const positions = [...game.activeSlots].sort((a,b) => (moved ? after : before)[a] - (moved ? after : before)[b]);
  const many = game.activeSlots.length > 4;
  const ROW_VH = rowVh(game.activeSlots.length);
  const prevTotals = game.history.length > 1 ? game.history[game.history.length - 2].totalsAfter : {};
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
            <div key={slot} className="row" style={{ ...colourVar(slot), top: `${positions.indexOf(slot) * ROW_VH}vh` }}>
              <span className="rank">{rank}</span>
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

export function CrewSummary({game}: {game: GameMachine}) {
  return <div className="screen crew-summary">
    <div className="intro-round">Oslo Roklubb · Crew highlights</div>
    <h1 className="heading">Together on the fjord</h1>
    <div className="crew-faces">{game.activeSlots.map(s => <Avatar key={s} id={game.slotInfo(s).avatar} />)}</div>
    <div className="crew-stats">
      <span><b>{Object.values(game.strokesTotal).reduce((a,b) => a+b,0)}</b> strokes</span>
      <span><b>{game.bestSync}</b> in sync</span>
      {game.settings.teamCup && <span><b>{game.cupsFilled}</b> team cups</span>}
    </div>
    <div className="hint">The podium is next</div>
  </div>;
}
