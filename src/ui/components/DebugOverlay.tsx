// Press D: raw values per slot. Fuller PM5 details (packets/s, both rates) come in milestone 2.
import type { ErgManager } from '../../erg/manager';
import type { GameMachine } from '../../game/machine';

export function DebugOverlay({ game, ergs, now }: { game: GameMachine; ergs: ErgManager; now: number }) {
  const lines = [`phase=${game.phase} t=${game.phaseElapsedS.toFixed(1)}s paused=${game.paused} intent=${JSON.stringify(game.intent())}`];
  for (const slot of [1, 2, 3, 4] as const) {
    const a = ergs.adapters[slot];
    const s = game.latest[slot];
    const st = game.lastStroke[slot];
    const pk = ergs.packets[slot];
    lines.push(
      `#${slot} ${a ? `${a.label} [${a.status}]` : 'none'}  pm5Rate=${s?.strokeRate ?? '-'} instRate=${st ? st.instRate.toFixed(1) : '-'} ` +
        `drive=${st?.driveTimeS.toFixed(2) ?? '-'} rec=${st?.recoveryTimeS.toFixed(2) ?? '-'} P=${st?.powerW ?? '-'}W ` +
        `strokes=${st?.strokeCount ?? 0} pkts=${pk?.count ?? 0} age=${pk?.lastT ? ((now - pk.lastT) / 1000).toFixed(1) + 's' : '-'}`,
    );
  }
  return <div className="debug">{lines.join('\n')}</div>;
}
