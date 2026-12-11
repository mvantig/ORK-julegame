import { config } from '../../config';
import type { Slot } from '../../erg/types';
import { groupBoxes, layoutProps } from '../layout';
import { formatSplit, wattsFromSplit } from '../../erg/physics';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { callStyle, colourVar } from '../theme';
import type { ErgManager } from '../../erg/manager';
import { ConnectionWarning } from '../components/SourceBadge';
import { LanePoints, PointsMeter, PointsPop } from '../components/PointsMeter';
import { Tuner } from '../components/Tuner';
import { RoundVisualView } from '../components/RoundVisual';
import { isQuickVisual } from '../components/QuickField';
import { Avatar } from '../components/Avatar';
import { TeamCup } from '../components/TeamCup';
import { rateOf } from '../../game/rounds/common';
import { objective } from '../../game/rounds';

/**
 * How strongly a lane glows: the harder someone pulls compared with their own warm-up, the brighter.
 * 0 at rest, about 0.6 at their normal power, 1 at 1.6 times it. Their own level, so everyone can glow.
 */
export function powerGlow(powerW: number | undefined, normalW: number, rowing: boolean): number {
  if (!rowing || !powerW || normalW <= 0) return 0;
  return Math.round(Math.min(1, (powerW / normalW) / 1.6) * 100) / 100;
}

export function Live({ game, ergs, onReconnect }: { game: GameMachine; ergs: ErgManager; onReconnect: (slot: Slot) => void }) {
  const r = game.round!;
  const lanes = layoutProps(game.activeSlots.length, game.settings.layout);
  const left = game.liveRemainingS;
  const pct = (left / game.roundDurationS) * 100;
  // Rowing alone: keep the tall meter with the gold personal-best line. In a group the points sit next to the name.
  const solo = game.activeSlots.length === 1;
  const cupFull = game.settings.teamCup && game.now < game.cupFullUntil;
  // The leader gets a golden glow (group games, once someone has points).
  const ranks = game.ranks();
  const visual = r.visual?.();
  const quick = isQuickVisual(visual);
  const leaderGlow = (slot: Slot) => !solo && ranks[slot] === 1 && (game.totals[slot] ?? 0) > 0;
  // Pairs and two-sided events (2 or more groups): one shared box around each group's lanes.
  const sides = objective(game.currentItem?.kind === 'objective' ? game.currentItem.id : '')?.sides;
  const grouped = groupBoxes(game.groups, game.activeSlots, game.settings.layout, (i) => (sides ? t.tugOfWar.sides[i] ?? '' : r.mode === 'team' ? t.groups.crew : t.groups.pair(i)));
  const laneView = (slot: Slot) => {
      const p = game.slotInfo(slot);
      const v = game.liveView(slot);
      // Until the first stroke after GO, show the player's last stroke from before.
      const prev = game.lastStroke[slot];
      // The rate shown is the rate scored (setting "Stroke rate": the PM5's own rate by default).
      const shownRate = v.rate ?? (prev && game.now - prev.t < 5000 ? rateOf(prev) : undefined);
      // Split events: the big split, the target bar and the lane colour all show the split being
      // scored (the PM5's split as each stroke is reported), so HOLD / FASTER / SLOWER always agrees
      // with the points. It changes once per stroke, like the scoring.
      // The watts glow may follow the monitor's newer pace: it is only a glow, not a score.
      const mon = game.latest[slot];
      const monFresh = mon?.paceS500 && game.now - mon.t < 3000 ? mon.paceS500 : undefined;
      const pace = v.paceS500 ?? prev?.paceS500;
      const power = monFresh ? Math.round(wattsFromSplit(monFresh)) : v.powerW ?? prev?.powerW;
      const gauge = v.gauge;
      const group = game.groupName(slot);
      const status = v.status;
      const run = game.runs[slot] ?? 0;
      const badge = run >= 3 ? `★ ${run} in a row` : v.badge;
      return (
        <div
          key={slot}
          className={`lane ${game.online[slot] ? status : 'lost'} ${solo ? 'with-meter' : ''} ${leaderGlow(slot) ? 'leader' : ''}`}
          style={{ ...colourVar(slot), ['--glow' as string]: powerGlow(power, game.baselineFor(slot).powerW, !!prev && game.now - prev.t < 3000) }}
        >
          <div className="lane-head">
            <span className="lane-num">{slot}</span>
            <span className="avatar"><Avatar id={p.avatar} /></span>
            <span className="nm">{game.rowerName(slot)}</span>
            {group && !grouped && <span className="group-tag">{group}</span>}
            {/* Room view: erg and connection details stay in the lobby and the coach's debug panel (D).
                A lane only shows a connection sign when something is wrong. */}
            <ConnectionWarning game={game} ergs={ergs} slot={slot} />
            <LanePoints points={v.points ?? 0} />
          </div>
          {!badge && game.activeSlots.length <= 4 && <PointsPop points={v.points ?? 0} />}
          {/* A quick pulse every time a stroke arrives: the erg is connected and counting. */}
          {prev && game.online[slot] && <span className="lane-beat" key={prev.t} />}
          {/* Plain-text badges ("Hit in 2.4 s") get a tick; badges that start with their own symbol do not. */}
          {badge && !(sides && grouped) && <div className={run >= 5 ? "lane-badge hot" : "lane-badge"}>{/^[\p{L}\p{N}]/u.test(badge) ? `✓ ${badge}` : badge}</div>}
          {!game.online[slot] && (
            <div className="lane-lost">
              📡 {ergs.stale(slot, game.now) ? 'No PM5 data' : t.lane.lost}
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
              <span className="lane-rate lane-split">{formatSplit(v.big.value)}</span>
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
  };
  return (
    <div className={`screen live game-live event-${r.id} ${game.inSync ? 'in-sync' : ''} ${quick ? 'with-field' : ''} ${game.rowingInSync ? 'rowing-sync' : ''}`}>
      {/* Everyone catching together, stroke after stroke: a rainbow behind the lanes that pulses on each shared catch. */}
      {game.rowingInSync && (
        <div className="rainbow" aria-hidden>
          <div className="rainbow-pulse" key={game.strokeSync.pulseAt} />
        </div>
      )}
      {/* The last 5 seconds: a huge number in the middle, one per second. */}
      {left > 0 && left <= 5 && <div className="final-count" key={Math.ceil(left)}>{Math.ceil(left)}</div>}
      {/* How far into the game we are, and the double-points finale. */}
      <div className="round-count">{t.round.count(game.objectiveNumber, game.roundCount)}</div>
      {game.isBonusRound && <div className="bonus-flag">{t.bonus.short}</div>}
      {/* A small team cup in the top-right corner, so the lanes get the full width of the screen. */}
      {game.settings.teamCup && <div className="live-corner"><TeamCup game={game} /></div>}
      {/* The call stays clear of the corner badges (a little narrower when the double-points flag shows). */}
      <h1 className="call" key={r.call()} style={callStyle(r.call(), game.isBonusRound ? 62 : 70, 15)}>{r.call()}</h1>
      <div className={`timebar ${left < 5 ? 'low' : ''}`}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <RoundVisualView visual={visual} avatars={Object.fromEntries(game.activeSlots.map((s) => [s, game.slotInfo(s).avatar]))} />
      <div className="live-body">
      <div className={`lanes ${lanes.className} ${grouped ? 'grouped' : ''}`} style={grouped ? undefined : lanes.style}>
        {/* Everyone on target at once: the whole screen celebrates, with a banner between the lanes. */}
        {/* One pill between the lanes: rowing in sync (the bigger feat) shows its rainbow pill in place of the gold one. */}
        {(cupFull || game.inSync || game.rowingInSync) && (
          <div className="lane-banners">
            {cupFull ? <div className="sync-banner cup-banner">🏆 {t.cup.full}</div>
              : game.rowingInSync ? <div className="rainbow-tag" key={`tag-${game.strokeSync.count}`}>🌈 {t.sync.rowing(game.strokeSync.count)}</div>
              : <div className="sync-banner">{r.mode === 'team' ? t.sync.crew : t.sync.all}</div>}
          </div>
        )}
        {grouped
          ? grouped.map((g, i) => (
              // Partners and sides share one box, so the room sees at a glance who rows together.
              <div key={i} className={`lane-group g${i}`} style={{ flexGrow: g.cols, gridTemplateColumns: `repeat(${g.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${g.rows}, minmax(0, 1fr))` }}>
                <div className="lane-group-tag">{g.label}</div>
                {g.slots.map(laneView)}
              </div>
            ))
          : game.activeSlots.map(laneView)}
      </div>
      </div>
    </div>
  );
}
