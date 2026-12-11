// CSV export of a finished game: one line per player per round.
import type { GameMachine } from './machine';

export function resultsCsv(g: GameMachine): string {
  const rows = [['date', 'slot', 'names', 'rower', 'round', 'round_type', 'points', 'streak_bonus', 'reaction_s', 'hit_pct', 'status']];
  for (const h of g.history) {
    for (const slot of g.activeSlots) {
      const r = h.result.perSlot[slot];
      if (!r) continue;
      rows.push([
        g.gameDate.slice(0, 10), String(slot), g.slotInfo(slot).names, h.rowers?.[slot] ?? g.slotInfo(slot).names,
        String(h.index + 1), h.roundName,
        String(r.points), String(h.streakBonus[slot] ?? 0),
        r.reactionS === null ? '' : r.reactionS.toFixed(2), String(Math.round(r.hitShare * 100)), h.voided ? 'void' : h.skipped ? 'early' : 'complete',
      ]);
    }
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
