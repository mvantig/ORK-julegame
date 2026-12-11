// Remembers player names, avatars, bot types and settings between sessions (browser localStorage).
import type { Baseline } from '../game/types';
import type { GameMachine } from '../game/machine';
import { OBJECTIVES } from '../game/rounds';
import { MAX_ERGS } from '../erg/types';

/** The objectives before step 2. Saved settings without a "known" list were made with these. */
const FIRST_OBJECTIVES = ['hitTheRate', 'rateLadder', 'splitSniper', 'freeze', 'ghostRhythm', 'chunkClub', 'ghostCrew', 'pairRate', 'pairLadder'];

const KEY = 'ork-jule-erg:v1';

export function load(game: GameMachine) {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.settings) {
      // Objectives added since the settings were saved join the random mix automatically;
      // ones the coach switched off stay off.
      const known: string[] = data.knownObjectives ?? FIRST_OBJECTIVES;
      const added = OBJECTIVES.map((o) => o.id).filter((id) => !known.includes(id));
      if (Array.isArray(data.settings.pool)) data.settings.pool = [...data.settings.pool, ...added];
      game.updateSettings(data.settings);
    }
    for (const s of data.slots ?? []) {
      if (s.slot >= 1 && s.slot <= MAX_ERGS) game.setSlot(s.slot, { names: s.names, avatar: s.avatar, botKind: s.botKind });
    }
  } catch {
    /* ignore broken or missing storage */
  }
}

export function save(game: GameMachine) {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      settings: game.settings,
      knownObjectives: OBJECTIVES.map((o) => o.id),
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
  downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), file);
}

export function downloadBlob(blob: Blob, file: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Personal bests (see game/bests.ts) ----------

const BESTS_KEY = 'ork-jule-erg:bests';

export function loadBests(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BESTS_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export function saveBests(bests: Record<string, number>) {
  try {
    localStorage.setItem(BESTS_KEY, JSON.stringify(bests));
  } catch {
    /* storage full or blocked: not important */
  }
}

// ---------- Remembered warm-ups ----------
// Each person's last measured warm-up, by name, so a game without warm-up still scores people
// against their own level.
const BASELINES_KEY = 'ork-jule-erg:baselines';

export function loadBaselines(): Record<string, Baseline> {
  try {
    const raw = localStorage.getItem(BASELINES_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export function saveBaselines(b: Record<string, Baseline>) {
  try {
    localStorage.setItem(BASELINES_KEY, JSON.stringify(b));
  } catch {
    /* storage full or blocked: not important */
  }
}

// ---------- Which PM5 sat on which erg tile ----------
// The Bluetooth list only shows serials ("PM5 430512345"). Remembering which serial was on which
// tile last time lets the tile say which one to pick, so the same erg lands in the same place.
const SEATS_KEY = 'ork-jule-erg:pm5-seats';

export function loadPm5Seats(): Record<number, string> {
  try {
    const raw = localStorage.getItem(SEATS_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

/** Remember that this PM5 is on this tile now (and no longer on any other). */
export function savePm5Seat(slot: number, label: string) {
  if (!label || label === 'PM5') return;
  const seats = loadPm5Seats();
  for (const k of Object.keys(seats)) if (seats[Number(k)] === label) delete seats[Number(k)];
  seats[slot] = label;
  try {
    localStorage.setItem(SEATS_KEY, JSON.stringify(seats));
  } catch {
    /* storage full or blocked: not important */
  }
}

const PROGRESS = 'ork-jule-erg:checkpoint-v1';
type Checkpoint = ReturnType<GameMachine['checkpoint']>;
export function saveProgress(game: GameMachine) {
  try {
    if (game.phase === 'result') localStorage.setItem(PROGRESS, JSON.stringify(game.checkpoint()));
    if (game.phase === 'podium' && readProgress()?.gameDate === game.gameDate) localStorage.removeItem(PROGRESS);
  } catch { /* Storage blocked. The current session stays playable. */ }
}

export function readProgress(): Checkpoint | null {
  try {
    const c: Checkpoint = JSON.parse(localStorage.getItem(PROGRESS) ?? 'null');
    if (!c?.settings || !Array.isArray(c.players) || !c.players.length || !Array.isArray(c.history) ||
        !c.history.length || !Array.isArray(c.playlist) || !c.playlist[c.roundIndex] ||
        !c.players.every(p => p.slot >= 1 && p.slot <= MAX_ERGS && Number.isFinite(c.totals[p.slot]))) return null;
    return c;
  } catch { return null; }
}
