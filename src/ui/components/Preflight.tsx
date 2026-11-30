// Pre-flight check: one screen in the lobby that shows, before people start rowing, whether everything
// for a smooth night works: Bluetooth for real ergs, sound, voice, full screen, the screen staying awake,
// and who has joined. Each line gets a green ✓ or an amber ! with what to do.
import { useEffect, useState } from 'react';
import { playSfx } from '../../audio/sfx';
import { bestVoice, listVoices, say } from '../../audio/voice';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { wakeLockActive } from '../wakeLock';

function Row({ ok, label, detail, action }: { ok: boolean; label: string; detail: string; action?: React.ReactNode }) {
  return (
    <div className="pf-row">
      <span className={`pf-mark ${ok ? 'ok' : 'warn'}`}>{ok ? '✓' : '!'}</span>
      <span>{label}<small>{detail}</small></span>
      <span>{action}</span>
    </div>
  );
}

export function Preflight({ game, onClose }: { game: GameMachine; onClose: () => void }) {
  const [bt, setBt] = useState<boolean | null>(null);
  const [, redraw] = useState(0);
  useEffect(() => {
    const nav = navigator as Navigator & { bluetooth?: { getAvailability?: () => Promise<boolean> } };
    if (!nav.bluetooth) { setBt(false); return; }
    if (!nav.bluetooth.getAvailability) { setBt(true); return; }
    nav.bluetooth.getAvailability().then(setBt, () => setBt(false));
  }, []);
  // Voices load a moment after the page opens, and full screen can change: look again now and then.
  useEffect(() => {
    const id = window.setInterval(() => redraw((x) => x + 1), 500);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    // While this is open, the game's keys are off (SPACE would start the game): ESC, SPACE or Enter close it.
    // A focused test button still works with Enter or SPACE.
    const onKey = (ev: KeyboardEvent) => {
      ev.stopPropagation();
      const onButton = (ev.target as HTMLElement)?.tagName === 'BUTTON';
      if (ev.key === 'Escape' || (!onButton && [' ', 'Enter'].includes(ev.key))) { ev.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const voices = listVoices().length;
  const full = !!document.fullscreenElement;
  // Green only when the lock is really held (the browser can refuse it, e.g. on battery saver).
  const awake = wakeLockActive();
  const joined = game.activeSlots.filter((s) => game.slotInfo(s).joined).length;
  return (
    <div className="preflight" onClick={onClose}>
      <div className="preflight-box" onClick={(e) => e.stopPropagation()}>
        <h2>✈️ {t.preflight.heading}</h2>
        <Row ok={!!bt} label={t.preflight.bluetooth} detail={bt ? t.preflight.bluetoothOk : t.preflight.bluetoothOff} />
        <Row ok label={t.preflight.sound} detail={t.preflight.soundDetail}
          action={<button className="btn" onClick={() => playSfx('sync')}>{t.preflight.soundTest}</button>} />
        <Row ok={voices > 0 && game.settings.voiceOn} label={t.preflight.voice} detail={game.settings.voiceOn ? t.preflight.voices(voices, game.settings.voiceName || bestVoice(listVoices())?.name) : t.preflight.voiceOff}
          action={<button className="btn" onClick={() => say(t.preflight.voiceTestText, true)}>{t.preflight.voiceTest}</button>} />
        <Row ok={full} label={t.preflight.fullscreen} detail={full ? t.preflight.fullscreenOn : t.preflight.fullscreenOff}
          action={!full && <button className="btn" onClick={() => void document.documentElement.requestFullscreen?.()}>{t.preflight.fullscreenGo}</button>} />
        <Row ok={awake} label={t.preflight.awake} detail={awake ? t.preflight.awakeOk : 'wakeLock' in navigator ? t.preflight.awakeRefused : t.preflight.awakeNo} />
        <Row ok={joined > 0} label={t.preflight.ergs} detail={t.preflight.ergsN(joined)} />
        <button className="btn big gold" style={{ alignSelf: 'center' }} onClick={onClose}>{t.preflight.close}</button>
      </div>
    </div>
  );
}
