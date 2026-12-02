// "Connect next erg": which tile the next PM5 goes to.
// Empty tiles first, then a tile waiting for its PM5, then a bot or keyboard rower (a real erg
// replaces it), and only then a new tile. Tiles with a real erg (connected or trying) are left alone.
import type { ErgManager } from '../erg/manager';
import { MAX_ERGS, type Slot } from '../erg/types';
import type { GameMachine } from '../game/machine';

export function connectNextTarget(game: GameMachine, ergs: ErgManager): { slot: Slot; add: boolean } | null {
  const tiles = game.lobbySlots;
  const empty = tiles.find((s) => game.slotInfo(s).mode === 'off');
  if (empty) return { slot: empty, add: false };
  const waiting = tiles.find((s) => game.slotInfo(s).mode === 'pm5' && ergs.pm5(s)?.status === 'disconnected');
  if (waiting) return { slot: waiting, add: false };
  const sim = tiles.find((s) => ['bot', 'manual'].includes(game.slotInfo(s).mode));
  if (sim) return { slot: sim, add: false };
  if (game.ergCount < MAX_ERGS) return { slot: (game.ergCount + 1) as Slot, add: true };
  return null;
}
