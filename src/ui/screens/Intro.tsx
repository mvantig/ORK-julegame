import { config } from '../../config';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { MODE_ICON } from '../../game/rounds';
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
  return (
    <div className="screen">
      <div className="intro-round">{t.round.getReady}</div>
      <div className="count-num" key={n}>{n}</div>
    </div>
  );
}
