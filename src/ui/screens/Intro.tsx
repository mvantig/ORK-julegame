import { config } from '../../config';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';

export function Intro({ game }: { game: GameMachine }) {
  const r = game.round!;
  return (
    <div className="screen" key={`intro-${game.roundIndex}`}>
      <div className="intro-round">{t.round.roundOf(game.roundIndex + 1, game.roundCount)}</div>
      <div className="intro-icon">{r.icon}</div>
      <h1 className="intro-name">{r.name}</h1>
      <p className="intro-rule">{r.rule}</p>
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
