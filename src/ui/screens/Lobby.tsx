import { config } from '../../config';
import { SLOTS, type Slot } from '../../erg/types';
import { AVATARS, type BotKind, type GameMachine, type SlotMode } from '../../game/machine';
import { t } from '../../i18n';
import { AVATAR_EMOJI, colourVar } from '../theme';

interface Props {
  game: GameMachine;
  onChange: () => void; // called after any slot change, so the app can save and sync ergs
}

const BOT_KINDS: BotKind[] = ['beginner', 'steady', 'showoff'];

export function Lobby({ game, onChange }: Props) {
  const set = (slot: Slot, patch: Parameters<GameMachine['setSlot']>[1]) => {
    game.setSlot(slot, patch);
    onChange();
  };
  const joined = game.activeSlots.length;
  return (
    <div className="screen">
      <h1 className="heading">{t.lobby.heading}</h1>
      <div className={`tiles layout-${game.settings.layout}`}>
        {SLOTS.map((slot) => {
          const p = game.slotInfo(slot);
          const left = config.joinStrokes - p.joinStrokes;
          const mode = (m: SlotMode) => set(slot, { mode: m });
          return (
            <div key={slot} className={`tile ${p.joined ? 'joined' : ''} ${p.mode === 'off' ? 'off' : ''}`} style={colourVar(slot)}>
              <div className="tile-top">
                <div className="slot-num">{slot}</div>
                <button
                  className="avatar"
                  title={t.avatars[p.avatar]}
                  onClick={() => set(slot, { avatar: AVATARS[(AVATARS.indexOf(p.avatar) + 1) % AVATARS.length] })}
                >
                  {AVATAR_EMOJI[p.avatar]}
                </button>
                <input
                  className="name"
                  value={p.names}
                  placeholder={t.lobby.namePlaceholder}
                  onChange={(e) => set(slot, { names: e.target.value })}
                />
              </div>
              <div className="tile-status">
                {p.mode === 'off' ? (
                  <span>{t.lobby.empty}</span>
                ) : p.joined ? (
                  <span className="ready">{t.lobby.joined}</span>
                ) : (
                  <>
                    <span>{t.lobby.rowToJoin}</span>
                    <div className="join-dots">
                      {Array.from({ length: config.joinStrokes }, (_, i) => (
                        <span key={i} className={i < p.joinStrokes ? 'done' : ''} />
                      ))}
                    </div>
                    <span className="tile-hint">{t.lobby.strokesToGo(left)}</span>
                  </>
                )}
              </div>
              <div className="tile-buttons">
                <button className={`btn ${p.mode === 'off' ? 'active' : ''}`} onClick={() => mode('off')}>{t.lobby.off}</button>
                {BOT_KINDS.map((k) => (
                  <button
                    key={k}
                    className={`btn ${p.mode === 'bot' && p.botKind === k ? 'active' : ''}`}
                    onClick={() => set(slot, { mode: 'bot', botKind: k })}
                  >
                    {t.lobby.bot}: {t.lobby.botKinds[k]}
                  </button>
                ))}
                <button className={`btn ${p.mode === 'manual' ? 'active' : ''}`} onClick={() => mode('manual')}>{t.lobby.manual}</button>
                <button className="btn" disabled title={t.lobby.connectComingSoon}>{t.lobby.connectErg}</button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="lobby-foot">
        <span>{t.lobby.startHint(joined)}</span>
        <button className="btn" onClick={() => { game.updateSettings({ layout: game.settings.layout === 'grid' ? 'row' : 'grid' }); onChange(); }}>
          {t.lobby.layout}: {game.settings.layout === 'grid' ? t.lobby.layoutGrid : t.lobby.layoutRow}
        </button>
      </div>
    </div>
  );
}
