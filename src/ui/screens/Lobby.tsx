import { useState } from 'react';
import { config } from '../../config';
import type { ErgManager } from '../../erg/manager';
import { bluetoothAvailable } from '../../erg/pm5/adapter';
import { MAX_ERGS, SLOTS, type Slot } from '../../erg/types';
import { AVATARS, type BotKind, type GameMachine, type SlotMode } from '../../game/machine';
import { connectNextTarget } from '../connectNext';
import { t } from '../../i18n';
import { colourVar } from '../theme';
import { SourceBadge } from '../components/SourceBadge';
import { CONNECT_ATTEMPTS } from '../../erg/pm5/adapter';
import { Preflight } from '../components/Preflight';
import { readProgress, downloadText, loadLastGame, loadPm5Seats, savePm5Seat } from '../storage';
import { layoutChoiceMatters, layoutProps } from '../layout';
import { Avatar } from '../components/Avatar';

interface Props {
  game: GameMachine;
  ergs: ErgManager;
  onChange: () => void; // called after any slot change, so the app can save and sync ergs
}

const BOT_KINDS: BotKind[] = ['beginner', 'steady', 'showoff'];

/**
 * Fair between ergs: the damper (drag factor) changes how heavy a stroke feels. Warn when one erg is
 * more than config.dragWarnSpread away from the middle value of the others.
 */
export function dragCheck(game: GameMachine) {
  const values: Partial<Record<Slot, number>> = {};
  for (const s of SLOTS) {
    const d = game.slotInfo(s).mode !== 'off' ? game.latest[s]?.dragFactor : undefined;
    if (d) values[s] = d;
  }
  const list = Object.values(values) as number[];
  const median = list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : undefined;
  const odd = list.length >= 2 ? SLOTS.filter((s) => values[s] !== undefined && Math.abs(values[s]! - median!) > config.dragWarnSpread) : [];
  return { values, median, odd };
}

export function Lobby({ game, ergs, onChange }: Props) {
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [preflight, setPreflight] = useState(false);
  const bt = bluetoothAvailable();
  // Runs inside the button click: browsers only open the Bluetooth chooser from a click.
  // If the chooser is cancelled, the tile goes back to what it was (a bot stays a bot).
  const showError = (slot: Slot, msg: string) => {
    setErrors((e) => ({ ...e, [slot]: msg }));
    window.setTimeout(() => setErrors((e) => (e[slot] === msg ? { ...e, [slot]: '' } : e)), 8000);
  };
  const connect = (slot: Slot, addedTile = false) => {
    setErrors((e) => ({ ...e, [slot]: '' }));
    const before = { ...game.slotInfo(slot) };
    ergs.connectPm5(slot).then(() => {
      const pm = ergs.pm5(slot);
      if (pm?.status === 'connected') savePm5Seat(slot, pm.label);
      onChange();
    }, (err: Error & { slot?: number }) => {
      const pm = ergs.pm5(slot);
      const never = !pm || (pm.status === 'disconnected' && !pm.deviceId);
      if (err?.name === 'TakenError') showError(slot, t.lobby.takenBy(err.slot ?? 0));
      else if (err?.name !== 'NotFoundError' && err?.name !== 'AbortError') showError(slot, t.lobby.connectFailed(err?.message ?? String(err)));
      if (never && (err?.name === 'NotFoundError' || err?.name === 'TakenError')) {
        if (addedTile && slot === game.ergCount) game.removeErg();
        else if (before.mode !== 'pm5') game.setSlot(slot, { mode: before.mode, botKind: before.botKind });
      }
      onChange();
    });
    onChange();
  };
  const next = connectNextTarget(game, ergs);
  const connectNext = () => {
    if (!next) return;
    let added = false;
    if (next.add) { game.addErg(); added = true; }
    connect(next.slot, added);
  };
  const seats = loadPm5Seats();
  const set = (slot: Slot, patch: Parameters<GameMachine['setSlot']>[1]) => {
    game.setSlot(slot, patch);
    onChange();
  };
  const joined = game.activeSlots.length;
  const drag = dragCheck(game);
  const [resume] = useState(readProgress);
  const lastGame = loadLastGame();
  const count = game.ergCount;
  const tiles = layoutProps(count, game.settings.layout);
  return (
    <div className="screen">
      {preflight && <Preflight game={game} onClose={() => setPreflight(false)} />}
      <h1 className="heading">{t.lobby.heading}</h1>
      {resume && <button className="btn recovery" disabled={!game.canResume(resume)}
        title={resume.players.map(s => s.slot + ' · ' + s.names + ' (' + s.mode + ')').join(', ')}
        onClick={() => { game.resume(resume); onChange(); }}>
        {game.canResume(resume) ? 'Resume' : 'Rejoin same lanes to resume'} · {resume.history.length} completed
      </button>}
      <div className={`tiles ${tiles.className}`} style={tiles.style}>
        {game.lobbySlots.map((slot) => {
          const p = game.slotInfo(slot);
          const left = config.joinStrokes - p.joinStrokes;
          const mode = (m: SlotMode) => set(slot, { mode: m });
          const pm = ergs.pm5(slot);
          const stroke = game.lastStroke[slot];
          const state = p.mode === 'off' ? 'empty'
            : pm && pm.status !== 'connected' ? pm.status
            : p.joined ? 'ready' : 'joining';
          return (
            <div key={slot} className={`tile state-${state} ${p.joined ? 'joined' : ''} ${p.mode === 'off' ? 'off' : ''} ${p.mode === 'pm5' ? 'real' : ''}`} style={colourVar(slot)}>
              <div className="tile-top">
                <div className="slot-num">{slot}</div>
                <button
                  className="avatar"
                  title={t.avatars[p.avatar]}
                  onClick={() => set(slot, { avatar: AVATARS[(AVATARS.indexOf(p.avatar) + 1) % AVATARS.length] })}
                >
                  <Avatar id={p.avatar} className="inline" />
                </button>
                <input
                  className="name"
                  value={p.names}
                  placeholder={t.lobby.namePlaceholder}
                  onChange={(e) => set(slot, { names: e.target.value })}
                />
              </div>
              <div className="tile-badges">
                <SourceBadge game={game} ergs={ergs} slot={slot} />
                {drag.values[slot] !== undefined && (
                  <div className={`drag ${drag.odd.includes(slot) ? 'drag-warn' : ''}`} title={t.lobby.dragHint}>
                    {t.lobby.drag(drag.values[slot]!)}
                  </div>
                )}
              </div>
              {/* A flash on every stroke: row and watch which tile lights up, so you know which erg is which. */}
              {stroke && p.mode !== 'off' && game.now - stroke.t < 1500 && <span className="tile-beat" key={stroke.t} />}
              <div className={`tile-status state-${state}`}>
                {state === 'empty' && (
                  <>
                    <span className="state-big">{t.lobby.empty}</span>
                    <span className="tile-hint">{seats[slot] ? t.lobby.lastTime(seats[slot]) : t.lobby.emptyHint}</span>
                  </>
                )}
                {state === 'disconnected' && (
                  <>
                    <button className="btn big gold" onClick={() => connect(slot)}>🚣 {t.lobby.connectErg}</button>
                    <span className="tile-hint">{seats[slot] ? t.lobby.pickThis(seats[slot]) : t.lobby.wakeHint}</span>
                  </>
                )}
                {state === 'connecting' && (
                  <>
                    <span className="state-big">{pm!.attempt > 0 ? t.lobby.connectingTry(pm!.attempt, CONNECT_ATTEMPTS) : t.status.connecting}</span>
                    <span className="tile-hint">{t.lobby.connectingHint}</span>
                  </>
                )}
                {state === 'lost' && (
                  <>
                    <button className="btn big gold" onClick={() => connect(slot)}>{t.lobby.reconnect}</button>
                    <span className="state-sub">{t.lobby.lostRetrying}</span>
                  </>
                )}
                {state === 'joining' && (
                  <>
                    <span className="state-big">{pm ? t.lobby.rowNow : t.lobby.rowToJoin}</span>
                    <div className="join-dots">
                      {Array.from({ length: config.joinStrokes }, (_, i) => (
                        <span key={i} className={i < p.joinStrokes ? 'done' : ''} />
                      ))}
                    </div>
                  </>
                )}
                {state === 'ready' && <span className="ready">{t.lobby.joined}</span>}
                {errors[slot] && <span className="tile-error">{errors[slot]}</span>}
              </div>
              <div className="tile-buttons">
                <button className={`btn ${p.mode === 'off' ? 'active' : ''}`} onClick={() => mode('off')}>{t.lobby.off}</button>
                {/* One Bot button: first click makes it a bot, next clicks cycle Beginner → Steady → Show-off. */}
                <button
                  className={`btn ${p.mode === 'bot' ? 'active' : ''}`}
                  title={t.lobby.botCycleHint}
                  onClick={() =>
                    set(slot, p.mode === 'bot'
                      ? { botKind: BOT_KINDS[(BOT_KINDS.indexOf(p.botKind) + 1) % BOT_KINDS.length], mode: 'bot' }
                      : { mode: 'bot' })
                  }
                >
                  <span className="btn-ico">🤖 </span>{p.mode === 'bot' ? <><span className="btn-pre">{t.lobby.bot}: </span>{t.lobby.botKinds[p.botKind]} ↻</> : t.lobby.bot}
                </button>
                <button className={`btn ${p.mode === 'manual' ? 'active' : ''}`} onClick={() => mode('manual')}><span className="btn-ico">🎮 </span>{t.lobby.manual}</button>
                <button
                  className={`btn ${p.mode === 'pm5' ? 'active' : ''}`}
                  disabled={!bt}
                  title={bt ? t.lobby.pm5Hint : t.lobby.noBluetooth}
                  onClick={() => connect(slot)}
                >
                  <span className="btn-ico">🚣 </span>{t.lobby.connectErg}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {drag.odd.length > 0 && <div className="drag-banner">⚠️ {t.lobby.dragWarn(drag.odd, drag.median!)}</div>}
      <div className="lobby-foot">
        {bt && (
          <button className={`btn big connect-next ${joined === 0 ? 'gold' : ''}`} disabled={!next} title={next ? t.lobby.connectNextHint : t.lobby.connectNextFull} onClick={connectNext}>
            🚣 {t.lobby.connectNext}
          </button>
        )}
        {joined > 0
          ? <button className="btn big gold" onClick={() => { game.press('space'); onChange(); }}>{t.lobby.startHint(joined)}</button>
          : <span>{t.lobby.startHint(joined)}</span>}
        <button className="btn big" onClick={() => setPreflight(true)}>✈️ {t.preflight.button}</button>
        {lastGame && <button className="btn" onClick={() => downloadText(lastGame.csv, lastGame.file)}>💾 {t.lobby.lastGame}</button>}
        {/* Any number of ergs from 1 to 8: add or remove them here, before the game starts. */}
        <button className="btn big" disabled={count >= MAX_ERGS} title={t.lobby.addErgHint(MAX_ERGS)} onClick={() => { game.addErg(); onChange(); }}>
          ➕ {t.lobby.addErg}
        </button>
        {count > 1 && (
          <button className="btn" onClick={() => { game.removeErg(); onChange(); }}>➖ {t.lobby.removeErg}</button>
        )}
        {layoutChoiceMatters(count) && (
          <button className="btn" onClick={() => { game.updateSettings({ layout: game.settings.layout === 'grid' ? 'row' : 'grid' }); onChange(); }}>
            {t.lobby.layout}: {game.settings.layout === 'grid' ? t.lobby.layoutGrid : t.lobby.layoutRow(count)}
          </button>
        )}
      </div>
    </div>
  );
}
