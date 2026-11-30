import { config } from '../../config';
import type { Slot } from '../../erg/types';
import { layoutProps } from '../layout';
import { formatSplit, wattsFromSplit } from '../../erg/physics';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { callStyle, colourVar } from '../theme';
import type { ErgManager } from '../../erg/manager';
import { ConnectionWarning } from '../components/SourceBadge';
import { LanePoints, PointsMeter, PointsPop } from '../components/PointsMeter';
import { Tuner, tunerHint } from '../components/Tuner';
import { RoundVisualView } from '../components/RoundVisual';
import { Avatar } from '../components/Avatar';
import { TeamCup } from '../components/TeamCup';

export function Live({ game, ergs, onReconnect }: { game: GameMachine; ergs: ErgManager; onReconnect: (slot: Slot) => void }) {
  const r = game.round!;
  const lanes = layoutProps(game.activeSlots.length, game.settings.layout);
  const left = game.liveRemainingS;
  const pct = (left / game.roundDurationS) * 100;
  // Rowing alone: keep the tall meter with the gold personal-best line. In a group the points sit next to the name.
  const solo = game.activeSlots.length === 1;
  const cupFull = game.settings.teamCup && game.now < game.cupFullUntil;
  return (
    <div className={`screen live ${game.inSync ? 'in-sync' : ''}`}>
      {/* The last 5 seconds: a huge number in the middle, one per second. */}
      {left > 0 && left <= 5 && <div className="final-count" key={Math.ceil(left)}>{Math.ceil(left)}</div>}
      <h1 className="call" key={r.call()} style={callStyle(r.call())}>{r.call()}</h1>
      <div className={`timebar ${left < 5 ? 'low' : ''}`}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <RoundVisualView visual={r.visual?.()} />
      <div className="live-body">
      <div className={`lanes ${lanes.className}`} style={lanes.style}>
        {/* Everyone on target at once: the whole screen celebrates, with a banner between the lanes. */}
        {cupFull ? <div className="sync-banner cup-banner">🏆 {t.cup.full}</div>
          : game.inSync && <div className="sync-banner">{r.mode === 'team' ? t.sync.crew : t.sync.all}</div>}
        {game.activeSlots.map((slot) => {
          const p = game.slotInfo(slot);
          const v = r.liveView(slot);
          // Optionally show the monitor's steadier averaged rate on screen (scoring still uses instRate).
          // Until the first stroke after GO, show the player's last stroke from before.
          const prev = game.lastStroke[slot];
          const shownRate = config.showMonitorRate ? game.latest[slot]?.strokeRate : v.rate ?? (prev && Math.round(prev.instRate));
          // Split and watts: copy the monitor's own current pace (updated every 0.5 s) so the lane
          // matches what the rower sees on the PM5. Watts follow from that pace, like on the PM5.
          // Falls back to the last stroke's values (bots, or no recent status packet).
          const mon = game.latest[slot];
          const monFresh = mon?.paceS500 && game.now - mon.t < 3000 ? mon.paceS500 : undefined;
          const pace = monFresh ?? v.paceS500 ?? prev?.paceS500;
          const power = monFresh ? Math.round(wattsFromSplit(monFresh)) : v.powerW ?? prev?.powerW;
          // Split objectives: show and steer with the monitor's smoothed split (scoring uses each stroke's own).
          const gauge = v.gauge?.kind === 'split' && v.big?.kind === 'split' && monFresh && v.gauge.value !== undefined
            ? { ...v.gauge, value: monFresh } : v.gauge;
          const group = game.groupName(slot);
          // The lane colour must agree with the bar inside it: when the bar uses the monitor's split,
          // so does the colour.
          const status = gauge !== v.gauge && gauge ? (tunerHint(gauge).cls as typeof v.status) : v.status;
          return (
            <div key={slot} className={`lane ${game.online[slot] ? status : 'lost'} ${solo ? 'with-meter' : ''}`} style={colourVar(slot)}>
              <div className="lane-head">
                <span className="lane-num">{slot}</span>
                <span className="avatar"><Avatar id={p.avatar} /></span>
                <span className="nm">{game.rowerName(slot)}</span>
                {group && <span className="group-tag">{group}</span>}
                {/* Room view: erg and connection details stay in the lobby and the coach's debug panel (D).
                    A lane only shows a connection sign when something is wrong. */}
                <ConnectionWarning game={game} ergs={ergs} slot={slot} />
                <LanePoints points={v.points ?? 0} />
              </div>
              <PointsPop points={v.points ?? 0} />
              {/* A quick pulse every time a stroke arrives: the erg is connected and counting. */}
              {prev && game.online[slot] && <span className="lane-beat" key={prev.t} />}
              {/* Plain-text badges ("Hit in 2.4 s") get a tick; badges that start with their own symbol do not. */}
              {v.badge && <div className="lane-badge">{/^[\p{L}\p{N}]/u.test(v.badge) ? `✓ ${v.badge}` : v.badge}</div>}
              {!game.online[slot] && (
                <div className="lane-lost">
                  📡 {t.lane.lost}
                  <small>{t.lane.lostHint}</small>
                  <button className="btn gold" onClick={() => onReconnect(slot)}>{t.lobby.reconnect}</button>
                </div>
              )}
              {status === 'on' && (
                <>
                  <span className="sparkle" style={{ left: '8%', top: '35%' }}>✨</span>
                  <span className="sparkle" style={{ right: '10%', top: '55%', animationDelay: '0.6s' }}>❄️</span>
                </>
              )}
              {solo && <PointsMeter points={v.points ?? 0} best={game.bestNow(slot)} />}
              {v.big?.kind === 'text' ? (
                <div className="lane-main lane-word" key={v.big.text}>
                  <span className="lane-text">{v.big.text}</span>
                  {v.big.sub && <span className="lane-unit">{v.big.sub}</span>}
                </div>
              ) : v.big?.kind === 'split' ? (
                <div className="lane-main">
                  <span className="lane-rate lane-split">{formatSplit(v.big.value !== undefined ? monFresh ?? v.big.value : undefined)}</span>
                  <span className="lane-unit">/500</span>
                </div>
              ) : (
                <div className="lane-main">
                  <span className="lane-rate">{shownRate ? Math.round(shownRate) : '–'}</span>
                  <span className="lane-unit">{t.round.rate}</span>
                </div>
              )}
              {gauge && <Tuner gauge={gauge} />}
              {/* Design rule: one big number + one target bar per lane. Split/watts only when the round needs them. */}
              {v.showPace && (
                <div className="lane-sub">
                  <span>{formatSplit(pace)}<small>/500</small></span>
                  <span>{power ?? '–'}<small>{t.round.watts}</small></span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {game.settings.teamCup && <TeamCup game={game} />}
      </div>
    </div>
  );
}
