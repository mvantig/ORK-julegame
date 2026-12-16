import { resultsCsv } from '../../game/csv';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { Confetti } from '../components/Confetti';
import { Star } from '../components/Star';
import { colourVar } from '../theme';
import { downloadBlob, downloadText } from '../storage';
import { championCard, championFileName } from '../championCard';
import { Avatar } from '../components/Avatar';
import { sharedPlaces } from '../../game/scoring';

export const csvFileName = (game: GameMachine) => `erg-party-${game.gameDate.slice(0, 16).replace(/[:T]/g, '-')}.csv`;

function downloadCsv(game: GameMachine) {
  downloadText(resultsCsv(game), csvFileName(game));
}

export function Podium({ game, onAgain, onErgLab }: { game: GameMachine; onAgain: () => void; onErgLab?: () => void }) {
  const order = game.ranksEntries();
  // Equal totals share a place (and are revealed together).
  const shared = sharedPlaces(game.totals, order);
  const step = game.podiumStep;
  const soloBest = order.length === 1 ? game.nightBests[order[0]] : undefined;
  // Visual order on the podium: 2nd, 1st, 3rd. Reveal 3rd first (step 1), then 2nd, then 1st.
  const places = [
    { slot: order[1], height: '24vh' },
    { slot: order[0], height: '32vh' },
    { slot: order[2], height: '17vh' },
  ]
    .filter((p) => p.slot !== undefined)
    .map((p) => ({ ...p, place: shared[p.slot], show: step >= 4 - Math.min(3, shared[p.slot]) }));
  return (
    <div className="screen">
      {step >= 3 && <Confetti />}
      <Star className="pod-star" />
      <h1 className="heading">{order.length === 1 ? t.podium.soloHeading : t.podium.heading}</h1>
      <div className="podium">
        {places.map(({ place, slot, show, height }) => {
          const p = game.slotInfo(slot);
          return (
            <div key={slot} className={`pod ${show ? 'show' : ''}`} style={colourVar(slot)}>
              <span className="avatar"><Avatar id={p.avatar} /></span>
              <span className="nm">{p.names}</span>
              <span className="ttl">{t.titles[game.titles[slot]]}</span>
              {order.length > 1 && game.nightBests[slot]?.isNew && <span className="best-tag">{t.podium.newBestShort}</span>}
              <div className="block" style={{ height }}>
                <span className="place">{place}</span>
                <span className="score">{game.totals[slot]} {t.podium.pts}</span>
              </div>
            </div>
          );
        })}
      </div>
      {/* Rowing alone: this game against your best game so far. */}
      {order.length === 1 && soloBest && (
        <div className={`night-best ${step >= 3 ? 'show' : ''}`}>
          {soloBest.isNew ? t.podium.newBestGame(soloBest.prev!) : soloBest.prev === undefined ? t.podium.firstGame : t.podium.bestGame(soloBest.prev)}
        </div>
      )}
      {order.length > 3 && (
        <div className={`others ${order.length > 5 ? 'many' : ''} ${step >= 3 ? 'show' : ''}`}>
          {order.slice(3).map((slot, i) => (
            <span key={slot}>
              {shared[slot] ?? i + 4}. <Avatar id={game.slotInfo(slot).avatar} className="inline" /> {game.slotInfo(slot).names} · {game.totals[slot]} {t.podium.pts} ·{' '}
              <span className="ttl">{t.titles[game.titles[slot]]}</span>
            </span>
          ))}
        </div>
      )}
      {/* The team cup: what the whole room did together. */}
      {game.settings.teamCup && game.cupsFilled > 0 && (
        <div className={`night-best ${step >= 3 ? 'show' : ''}`}>{t.cup.podium(game.cupsFilled)}</div>
      )}
      {step >= 3 && (
        <div className="lobby-foot">
          {order.length > 1 && (
            <button className="btn big gold" onClick={() => void championCard(game).then((b) => downloadBlob(b, championFileName(game)))}>📸 {t.champion.save}</button>
          )}
          <button className="btn big" onClick={() => downloadCsv(game)}>💾 {t.podium.save}</button>
          {onErgLab && <button className="btn big" onClick={onErgLab}>🔬 {t.erglab.save}</button>}
          <button className="btn big red" onClick={onAgain}>{t.podium.again}</button>
        </div>
      )}
    </div>
  );
}
