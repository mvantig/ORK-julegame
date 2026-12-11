// Shows what is behind a player slot (real erg, bot, manual, empty) and whether it is connected:
// a green dot = connected, amber = connecting, red = not connected / lost.
import type { ErgManager } from '../../erg/manager';
import type { Slot } from '../../erg/types';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';

export type Light = 'green' | 'amber' | 'red' | 'grey';

export function slotSource(game: GameMachine, ergs: ErgManager, slot: Slot) {
  const p = game.slotInfo(slot);
  const pm = ergs.pm5(slot);
  if (p.mode === 'pm5') {
    if (ergs.stale(slot, game.now)) return {icon: '📡', kind: t.source.real, detail: pm?.label, light: 'amber' as Light, status: 'No data'};
    const st = pm?.status ?? 'disconnected';
    const light: Light = st === 'connected' ? 'green' : st === 'connecting' ? 'amber' : 'red';
    return { icon: '🚣', kind: t.source.real, detail: pm && pm.label !== 'PM5' ? pm.label : '', light, status: t.status[st] };
  }
  return slotSourceOther(game, slot);
}

/** Just the serial of a PM5 name ("PM5 431449874 Row" → "431449874"): the part that tells ergs apart. */
export function pm5Serial(label: string): string {
  return label.replace(/^PM5\s*/i, '').replace(/\s*Row$/i, '') || label;
}

function slotSourceOther(game: GameMachine, slot: Slot) {
  const p = game.slotInfo(slot);
  if (p.mode === 'bot') return { icon: '🤖', kind: t.source.bot, detail: t.lobby.botKinds[p.botKind], light: 'green' as Light, status: t.status.connected };
  if (p.mode === 'manual') return { icon: '🎮', kind: t.source.manual, detail: t.source.manualDetail, light: 'green' as Light, status: t.status.connected };
  return { icon: '⚪', kind: t.source.empty, detail: '', light: 'grey' as Light, status: '' };
}

/** Big pill for lobby tiles. */
export function SourceBadge({ game, ergs, slot }: { game: GameMachine; ergs: ErgManager; slot: Slot }) {
  const s = slotSource(game, ergs, slot);
  return (
    <div className={`source source-${game.slotInfo(slot).mode} light-${s.light}`}>
      <span className="light" aria-hidden />
      <span className="source-icon">{s.icon}</span>
      <span className="source-kind">{s.kind}</span>
      {s.detail && <span className="source-detail">{game.slotInfo(slot).mode === 'pm5' ? pm5Serial(s.detail) : s.detail}</span>}
      {/* The green light already says "connected": words only when something needs attention. */}
      {s.status && s.light !== 'green' && <span className="source-status">{s.status}</span>}
    </div>
  );
}

/** Live lanes: nothing while all is well; a blinking amber or red signal when a real erg is connecting or lost. */
export function ConnectionWarning({ game, ergs, slot }: { game: GameMachine; ergs: ErgManager; slot: Slot }) {
  const s = slotSource(game, ergs, slot);
  if (s.light === 'green' || s.light === 'grey') return null;
  return (
    <span className={`source-mini light-${s.light}`} title={`${s.kind} ${s.detail} ${s.status}`}>
      <span className="light" aria-hidden />
      📡
    </span>
  );
}

/** Small icon + light (kept for the lobby and debug views). */
export function SourceMini({ game, ergs, slot }: { game: GameMachine; ergs: ErgManager; slot: Slot }) {
  const s = slotSource(game, ergs, slot);
  return (
    <span className={`source-mini light-${s.light}`} title={`${s.kind} ${s.detail} ${s.status}`}>
      <span className="light" aria-hidden />
      {s.icon}
    </span>
  );
}

/** Small line at the bottom of a tile or lane: which physical erg this is, e.g. "Erg 1 · PM5 430123456". */
export function ErgId({ game, ergs, slot }: { game: GameMachine; ergs: ErgManager; slot: Slot }) {
  const s = slotSource(game, ergs, slot);
  const id = game.slotInfo(slot).mode === 'pm5' ? s.detail || t.source.real : s.kind + (s.detail ? ` (${s.detail})` : '');
  return <div className="erg-id">{t.lobby.slot} {slot} · {id}</div>;
}
