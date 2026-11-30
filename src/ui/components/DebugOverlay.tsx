// Press D: raw values per slot, packet rates, both stroke rates, and PM5 recording.
import { useState } from 'react';
import type { ErgManager } from '../../erg/manager';
import { Pm5BleAdapter } from '../../erg/pm5/adapter';
import { SLOTS } from '../../erg/types';
import type { GameMachine } from '../../game/machine';
import { config } from '../../config';
import { t } from '../../i18n';

export function DebugOverlay({ game, ergs, now, onChange }: { game: GameMachine; ergs: ErgManager; now: number; onChange: () => void }) {
  const [msg, setMsg] = useState('');
  const lines = [
    `phase=${game.phase} t=${game.phaseElapsedS.toFixed(1)}s paused=${game.paused} intent=${JSON.stringify(game.intent())}`,
    `rate shown and scored: ${game.settings.rateSource === 'instant' ? 'instant (our per-stroke rate)' : 'PM5 (the monitor\'s own rate)'}`,
  ];
  for (const slot of SLOTS) {
    const a = ergs.adapters[slot];
    const s = game.latest[slot];
    const st = game.lastStroke[slot];
    const pk = ergs.packets[slot];
    const age = pk?.lastT ? ((now - pk.lastT) / 1000).toFixed(1) + 's' : '-';
    lines.push(
      `#${slot} ${a ? `${a.label} [${a.status}]` : 'none'}  pkts=${pk?.count ?? 0} (${(pk?.perSecond ?? 0).toFixed(1)}/s) age=${age}` +
        (a instanceof Pm5BleAdapter ? ` ble=${a.decoder.stats.packets} bad=${a.decoder.stats.bad} jitter=±${a.decoder.stats.jitterMs.toFixed(0)}ms connect=${(a.connectMs / 1000).toFixed(1)}s${a.error ? ' err=' + a.error : ''}` : ''),
    );
    if (a)
      lines.push(
        `    pm5Rate=${s?.strokeRate ?? '-'} instRate=${st ? st.instRate.toFixed(1) : '-'} drive=${st?.driveTimeS.toFixed(2) ?? '-'}s ` +
          `rec=${st?.recoveryTimeS.toFixed(2) ?? '-'}s P=${st?.powerW ?? '-'}W pace=${st?.paceS500.toFixed(1) ?? '-'} ` +
          `strokes=${st?.strokeCount ?? 0} len=${st?.driveLengthM?.toFixed(2) ?? '-'}m peak=${st?.peakForceLbf?.toFixed(0) ?? '-'}lbf drag=${s?.dragFactor ?? '-'} state=${s?.strokeState ?? '-'} hr=${s?.heartRate ?? '-'} dist=${s?.distanceM.toFixed(0) ?? '-'}m`,
      );
  }
  // Sync timing check: how far apart were everyone's most recent catches (strokes in the last 1.5 s)?
  const catches = SLOTS
    .map((s) => game.lastStroke[s])
    .filter((e) => e && now - e.t < 4000)
    .map((e) => e!.catchT ?? e!.t);
  const recent = catches.filter((c) => Math.max(...catches) - c < 1500);
  lines.push(t.debug.sync(recent.length >= 2 ? Math.max(...recent) - Math.min(...recent) : null));
  if (ergs.recorder.active) lines.push(`REC ● ${ergs.recorder.packets.length} packets`);
  const toggle = () => {
    const r = ergs.toggleRecording();
    setMsg(r === 'no-pm5' ? t.debug.noPm5 : '');
    onChange();
  };
  return (
    <div className="debug">
      {lines.join('\n')}
      {'\n'}
      <button className="btn" onClick={toggle}>{ergs.recorder.active ? t.debug.stop : t.debug.record}</button> {msg}
    </div>
  );
}
