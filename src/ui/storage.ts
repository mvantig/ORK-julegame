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

// ---------- The last finished game, saved automatically ----------
// So the results are not lost if someone presses SPACE on the podium before "Save results".

const LAST_GAME_KEY = 'ork-jule-erg:last-game';

export function saveLastGame(csv: string, file: string) {
  try {
    localStorage.setItem(LAST_GAME_KEY, JSON.stringify({ csv, file }));
  } catch {
    /* storage full or blocked: not important */
  }
}

export function loadLastGame(): { csv: string; file: string } | null {
  try {
    const raw = localStorage.getItem(LAST_GAME_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Download some text as a file (CSV results). */
export function downloadText(text: string, file: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
