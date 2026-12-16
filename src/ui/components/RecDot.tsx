// ErgLab's red REC dot: always visible while a game is being recorded. On the set-up screens it is a
// button that switches recording off (or back on), and the lobby says in one line what it means.
import type { ErgLab } from '../../erglab/recorder';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';

export function RecDot({ game, lab, onChange }: { game: GameMachine; lab: ErgLab; onChange: () => void }) {
  const on = lab.recording;
  const setUp = game.phase === 'title' || game.phase === 'lobby' || game.phase === 'settings';
  if (!on && !setUp) return null;
  const toggle = () => {
    game.updateSettings({ erglab: !game.settings.erglab });
    onChange();
  };
  return (
    <div className={`erglab-rec ${on ? 'on' : 'off'}`}>
      {setUp ? (
        <button className="erglab-dot" title={t.erglab.recHint} onClick={toggle}>{on ? `● ${t.erglab.rec}` : `○ ${t.erglab.recOff}`}</button>
      ) : (
        <span className="erglab-dot" title={t.erglab.recHint}>● {t.erglab.rec}</span>
      )}
      {game.phase === 'lobby' && <span className="erglab-note">{on ? t.erglab.notice : t.erglab.noticeOff}</span>}
    </div>
  );
}
