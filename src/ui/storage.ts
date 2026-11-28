// Remembers player names, avatars, bot types and settings between sessions (browser localStorage).
import type { GameMachine } from '../game/machine';

const KEY = 'ork-jule-erg:v1';

export function load(game: GameMachine) {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.settings) game.updateSettings(data.settings);
    for (const s of data.slots ?? []) {
      if (s.slot >= 1 && s.slot <= 4) game.setSlot(s.slot, { names: s.names, avatar: s.avatar, botKind: s.botKind });
    }
  } catch {
    /* ignore broken or missing storage */
  }
}

export function save(game: GameMachine) {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      settings: game.settings,
      slots: game.slots.map(({ slot, names, avatar, botKind }) => ({ slot, names, avatar, botKind })),
    }));
  } catch {
    /* storage full or blocked: not important */
  }
}
