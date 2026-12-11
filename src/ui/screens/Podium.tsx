import { resultsCsv } from '../../game/csv';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { Confetti } from '../components/Confetti';
import { Star } from '../components/Star';
import { colourVar } from '../theme';
import { downloadBlob, downloadText } from '../storage';
import { crewCard, championCard, championFileName } from '../championCard';
import { Avatar } from '../components/Avatar';

export const csvFileName = (game: GameMachine) => `erg-party-${game.gameDate.slice(0, 16).replace(/[:T]/g, '-')}.csv`;

function downloadCsv(game: GameMachine) {
  downloadText(resultsCsv(game), csvFileName(game));
}

export function Podium({ game, onAgain }: { game: GameMachine; onAgain: () => void }) {
  const order = game.ranksEntries();
  const ranks = game.ranks();
  const step = game.podiumStep;
  const soloBest = order.length === 1 ? game.nightBests[order[0]] : undefined;
  // Visual order on the podium: 2nd, 1st, 3rd. Reveal 3rd first (step 1), then 2nd, then 1st.
  const places = [
    { place: 2, slot: order[1], show: step >= 2, height: '24vh' },
    { place: 1, slot: order[0], show: step >= 3, height: '32vh' },
    { place: 3, slot: order[2], show: step >= 1, height: '17vh' },
   ].filter((p) => p.slot !== undefined).map(p => {
    const place = ranks[p.slot];
    return {slot:p.slot, place, show:step >= 4-place, height:['','30vh','23vh','16vh'][place]};
  });
  return (
    <div className="screen podium-screen">
      {step >= 3 && <Confetti />}
      <Star className="pod-star" />
      <h1 className="heading">{order.length === 1 ? t.podium.soloHeading : t.podium.heading}</h1>
      <div className="podium">
        {places.map(({ place, slot, show, height }) => {
          const p = game.slotInfo(slot);
          return (
            <div key={slot} className={`pod ${place === 1 ? 'champ' : ''} ${show ? 'show' : ''}`} style={colourVar(slot)}>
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
              {ranks[slot]}. <Avatar id={game.slotInfo(slot).avatar} className="inline" /> {game.slotInfo(slot).names} · {game.totals[slot]} {t.podium.pts} ·{' '}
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
          <button className="btn big" onClick={() => void crewCard(game).then(b => downloadBlob(b, championFileName(game).replace('champions','crew')))}>Crew picture</button>
          <button className="btn big" onClick={() => downloadCsv(game)}>💾 {t.podium.save}</button>
          <button className="btn big red" onClick={onAgain}>{t.podium.again}</button>
        </div>
      )}
    </div>
  );
}
