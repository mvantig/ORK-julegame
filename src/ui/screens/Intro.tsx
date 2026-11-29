import { config } from '../../config';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { MODE_ICON } from '../../game/rounds';
import { formatSplit } from '../../erg/physics';
import { AVATAR_EMOJI, colourVar } from '../theme';

export function Intro({ game }: { game: GameMachine }) {
  const r = game.round!;
  return (
    <div className="screen" key={`intro-${game.roundIndex}`}>
      <div className="intro-round">{t.round.roundOf(game.objectiveNumber, game.roundCount)}</div>
      <div className="intro-icon">{r.icon}</div>
      <h1 className="intro-name">{r.name}</h1>
      <div className="intro-mode">{MODE_ICON[r.mode]} {t.modes[r.mode]}</div>
      <p className="intro-rule">{r.rule}</p>
      {/* Pairs sharing an erg: who rows this objective and who rests. */}
      {game.anyPairs && (
        <div className="intro-rowers">
          {game.activeSlots.filter((s) => game.isPair(s)).map((slot) => (
            <span key={slot} className="intro-rower" style={colourVar(slot)}>
              {t.round.rowsRests(game.rowerName(slot), game.restingName(slot)!)}
            </span>
          ))}
        </div>
      )}
      {/* Pairs: who rows with whom this time. */}
      {r.mode === 'pairs' && game.groups && (
        <div className="intro-groups">
          {game.groups.map((g, i) => (
            <div key={i} className="intro-group">
              <b>{t.groups.pair(i)}</b>
              {g.map((slot) => (
                <span key={slot} className="group-member" style={colourVar(slot)}>
                  {AVATAR_EMOJI[game.slotInfo(slot).avatar]} {game.rowerName(slot)}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="timebar" style={{ maxWidth: '60vw' }}>
        <div style={{ width: `${100 - (game.phaseElapsedS / config.timing.introS) * 100}%` }} />
      </div>
    </div>
  );
}

export function Countdown({ game }: { game: GameMachine }) {
  const n = Math.max(1, config.timing.countdownS - Math.floor(game.phaseElapsedS));
  const id = game.round?.id;
  return (
    <div className="screen">
      <div className="intro-round">{t.round.getReady}</div>
      <div className="count-num" key={n}>{n}</div>
      {/* Personal targets are shown before GO, so nobody is surprised (rate calls stay secret). */}
      {id === 'splitSniper' && (
        <div className="intro-rowers">
          {game.activeSlots.map((slot) => (
            <span key={slot} className="intro-rower" style={colourVar(slot)}>
              {AVATAR_EMOJI[game.slotInfo(slot).avatar]} {game.rowerName(slot)}: {formatSplit(game.baselineFor(slot).splitS500)}
            </span>
          ))}
        </div>
      )}
      {id === 'chunkClub' && <div className="intro-mode">{t.chunkClub.firstUp}</div>}
    </div>
  );
}
