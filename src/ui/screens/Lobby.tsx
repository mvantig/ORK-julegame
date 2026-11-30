import { useState } from 'react';
import { config } from '../../config';
import type { ErgManager } from '../../erg/manager';
import { bluetoothAvailable } from '../../erg/pm5/adapter';
import { MAX_ERGS, SLOTS, type Slot } from '../../erg/types';
import { AVATARS, type BotKind, type GameMachine, type SlotMode } from '../../game/machine';
import { t } from '../../i18n';
import { colourVar } from '../theme';
import { ErgId, SourceBadge } from '../components/SourceBadge';
import { CONNECT_ATTEMPTS } from '../../erg/pm5/adapter';
import { Preflight } from '../components/Preflight';
import { downloadText, loadLastGame } from '../storage';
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
  const connect = (slot: Slot) => {
    setErrors((e) => ({ ...e, [slot]: '' }));
    ergs.connectPm5(slot).then(onChange, (err: Error) => {
      // Pressing Cancel in the chooser is not an error worth showing.
      if (err?.name !== 'NotFoundError') setErrors((e) => ({ ...e, [slot]: t.lobby.connectFailed(err?.message ?? String(err)) }));
      onChange();
    });
    onChange();
  };
  const set = (slot: Slot, patch: Parameters<GameMachine['setSlot']>[1]) => {
    game.setSlot(slot, patch);
    onChange();
  };
  const joined = game.activeSlots.length;
  const drag = dragCheck(game);
  const lastGame = loadLastGame();
  const count = game.ergCount;
  const tiles = layoutProps(count, game.settings.layout);
  return (
    <div className="screen">
      {preflight && <Preflight game={game} onClose={() => setPreflight(false)} />}
      <h1 className="heading">{t.lobby.heading}</h1>
      <div className={`tiles ${tiles.className}`} style={tiles.style}>
        {game.lobbySlots.map((slot) => {
          const p = game.slotInfo(slot);
          const left = config.joinStrokes - p.joinStrokes;
          const mode = (m: SlotMode) => set(slot, { mode: m });
          const pm = ergs.pm5(slot);
          return (
            <div key={slot} className={`tile ${p.joined ? 'joined' : ''} ${p.mode === 'off' ? 'off' : ''} ${p.mode === 'pm5' ? 'real' : ''}`} style={colourVar(slot)}>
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
              <SourceBadge game={game} ergs={ergs} slot={slot} />
              {drag.values[slot] !== undefined && (
                <div className={`drag ${drag.odd.includes(slot) ? 'drag-warn' : ''}`} title={t.lobby.dragHint}>
                  {t.lobby.drag(drag.values[slot]!)}
                </div>
              )}
              <div className="tile-status">
                {p.mode === 'off' ? (
                  <span>{t.lobby.empty}</span>
                ) : pm && pm.status !== 'connected' ? (
                  <>
                    <span>{pm.status === 'connecting' && pm.attempt > 0 ? t.source.attempt(pm.attempt, CONNECT_ATTEMPTS) : t.status[pm.status]}</span>
                    {pm.status === 'lost' && <button className="btn big gold" onClick={() => connect(slot)}>{t.lobby.reconnect}</button>}
                    {pm.status === 'disconnected' && <button className="btn big gold" onClick={() => connect(slot)}>{t.lobby.connectErg}</button>}
                    <span className="tile-hint">{t.lobby.pm5Hint}</span>
                  </>
                ) : p.joined ? (
                  <span className="ready">{t.lobby.joined}</span>
                ) : (
                  <>
                    <span>{pm ? t.lobby.pm5RowToJoin(pm.label) : t.lobby.rowToJoin}</span>
                    <div className="join-dots">
                      {Array.from({ length: config.joinStrokes }, (_, i) => (
                        <span key={i} className={i < p.joinStrokes ? 'done' : ''} />
                      ))}
                    </div>
                    <span className="tile-hint">{t.lobby.strokesToGo(left)}</span>
                  </>
                )}
              </div>
              {errors[slot] && <div className="tile-hint" style={{ color: 'var(--s1)' }}>{errors[slot]}</div>}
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
                  🤖 {t.lobby.bot}{p.mode === 'bot' ? `: ${t.lobby.botKinds[p.botKind]} ↻` : ''}
                </button>
                <button className={`btn ${p.mode === 'manual' ? 'active' : ''}`} onClick={() => mode('manual')}>🎮 {t.lobby.manual}</button>
                <button
                  className={`btn ${p.mode === 'pm5' ? 'active' : ''}`}
                  disabled={!bt}
                  title={bt ? t.lobby.pm5Hint : t.lobby.noBluetooth}
                  onClick={() => connect(slot)}
                >
                  🚣 {t.lobby.connectErg}
                </button>
              </div>
              <ErgId game={game} ergs={ergs} slot={slot} />
            </div>
          );
        })}
      </div>
      {drag.odd.length > 0 && <div className="drag-banner">⚠️ {t.lobby.dragWarn(drag.odd, drag.median!)}</div>}
      <div className="lobby-foot">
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
