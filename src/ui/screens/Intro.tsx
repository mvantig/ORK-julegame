import { config } from '../../config';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { MODE_ICON } from '../../game/rounds';
import { formatSplit } from '../../erg/physics';
import { colourVar } from '../theme';
import { TransitionOverlay } from '../components/Transition';
import type { Hype } from '../../game/hype';
import { Avatar } from '../components/Avatar';
import { ObjectiveIcon } from '../components/ObjectiveIcon';

/** The motivating line under the rule, in words. */
function hypeText(h: Hype): string {
  switch (h.kind) {
    case 'first': return t.hype.first;
    case 'last': return t.hype.last(h.gap);
    case 'close': return t.hype.close(h.a, h.b, h.gap);
    case 'streak': return t.hype.streak(h.name, h.n);
    case 'chase': return t.hype.chase(h.leader, h.gap);
    case 'solo': return t.hype.solo(h.name);
    case 'beat': return t.hype.beat(h.name, h.best);
    case 'tip': return t.hype.tips[h.i % t.hype.tips.length];
  }
}

export function Intro({ game }: { game: GameMachine }) {
  const r = game.round!;
  return (
    // The speaker delay holds back the transition's moving parts (to match the late sound), so the
    // curtain's fade and the card's parts wait the same amount (--tr-delay in styles.css).
    <div className={game.settings.training ? 'screen' : 'screen intro-after'} key={`intro-${game.roundIndex}`} style={{ ['--tr-delay' as string]: `${game.settings.latencyMs}ms` }}>
      {!game.settings.training && <TransitionOverlay kind={game.transition} delayMs={game.settings.latencyMs} />}
      <div className="intro-round">{t.round.roundOf(game.objectiveNumber, game.roundCount)}</div>
      {game.isBonusRound && <div className="bonus-badge">{t.bonus.badge}</div>}
      <div className="intro-icon"><ObjectiveIcon id={r.id} fallback={r.icon} /></div>
      <h1 className="intro-name">{r.name}</h1>
      <div className="intro-mode">{MODE_ICON[r.mode]} {t.modes[r.mode]}</div>
      <p className="intro-rule">{r.rule}</p>
      <div className="intro-hype">{hypeText(game.hype)}</div>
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
                  <Avatar id={game.slotInfo(slot).avatar} className="inline" /> {game.rowerName(slot)}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="timebar" style={{ maxWidth: '60vw' }}>
        <div style={{ width: `${Math.max(0, 100 - (game.phaseElapsedS / game.introSeconds) * 100)}%` }} />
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
              <Avatar id={game.slotInfo(slot).avatar} className="inline" /> {game.rowerName(slot)}: {formatSplit(game.baselineFor(slot).splitS500)}
            </span>
          ))}
        </div>
      )}
      {id === 'chunkClub' && <div className="intro-mode">{t.chunkClub.firstUp}</div>}
    </div>
  );
}
