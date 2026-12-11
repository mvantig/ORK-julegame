// Pre-flight check: one screen in the lobby that shows, before people start rowing, whether everything
// for a smooth night works: Bluetooth for real ergs, sound, voice, full screen, the screen staying awake,
// and who has joined. Each line gets a green ✓ or an amber ! with what to do.
import { useEffect, useRef, useState } from 'react';
import { playSfx } from '../../audio/sfx';
import { bestVoice, listVoices, recordedVoiceReady, say } from '../../audio/voice';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { offlineState } from '../offline';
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

/** The coach said the test sound reached the room (kept while the page is open). */
let soundHeard = false;

/** Buttons and other things Tab can reach inside an element. */
const focusables = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')];

export function Preflight({ game, onClose }: { game: GameMachine; onClose: () => void }) {
  const [bt, setBt] = useState<boolean | null>(null);
  const [, redraw] = useState(0);
  const [heard, setHeard] = useState(soundHeard);
  const [tested, setTested] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  // A proper dialog: focus moves into it when it opens and goes back to the button that opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    box?.focus(); // the box itself, so SPACE still closes it; Tab then walks its buttons
    return () => opener?.focus?.();
  }, []);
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
      // Tab and Shift+Tab go round the buttons in here and never into the lobby behind it.
      if (ev.key === 'Tab' && boxRef.current) {
        const f = focusables(boxRef.current);
        if (!f.length) return void ev.preventDefault();
        const i = f.indexOf(document.activeElement as HTMLElement);
        const next = ev.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i === f.length - 1 || i < 0 ? 0 : i + 1);
        ev.preventDefault();
        f[next].focus();
        return;
      }
      const onButton = (ev.target as HTMLElement)?.tagName === 'BUTTON';
      if (ev.key === 'Escape' || (!onButton && [' ', 'Enter'].includes(ev.key))) { ev.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const voices = listVoices().length;
  const recorded = recordedVoiceReady(game.settings.voicePack);
  const full = !!document.fullscreenElement;
  // Green only when the lock is really held (the browser can refuse it, e.g. on battery saver).
  const awake = wakeLockActive();
  const offline = offlineState();
  const joined = game.activeSlots.filter((s) => game.slotInfo(s).joined).length;
  return (
    <div className="preflight" onClick={onClose}>
      <div className="preflight-box" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="pf-heading" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h2 id="pf-heading">✈️ {t.preflight.heading}</h2>
        <Row ok={!!bt} label={t.preflight.bluetooth} detail={bt ? t.preflight.bluetoothOk : t.preflight.bluetoothOff} />
        {/* Sound turns green only when the coach says the room heard the test sound. */}
        <Row ok={heard} label={t.preflight.sound} detail={heard ? t.preflight.soundHeard : t.preflight.soundDetail}
          action={<>
            <button className="btn" onClick={() => { playSfx('sync'); setTested(true); }}>{t.preflight.soundTest}</button>
            {tested && !heard && <button className="btn gold" onClick={() => { soundHeard = true; setHeard(true); }}>{t.preflight.soundYes}</button>}
          </>} />
        <Row ok={(recorded || voices > 0) && game.settings.voiceOn} label={t.preflight.voice}
          detail={!game.settings.voiceOn ? t.preflight.voiceOff
            : recorded ? t.preflight.recorded(t.settings.voicePacks[game.settings.voicePack], voices)
            : t.preflight.voices(voices, game.settings.voiceName || bestVoice(listVoices())?.name)}
          action={<button className="btn" onClick={() => say(t.preflight.voiceTestText, true)}>{t.preflight.voiceTest}</button>} />
        <Row ok={full} label={t.preflight.fullscreen} detail={full ? t.preflight.fullscreenOn : t.preflight.fullscreenOff}
          action={!full && <button className="btn" onClick={() => void document.documentElement.requestFullscreen?.()}>{t.preflight.fullscreenGo}</button>} />
        <Row ok={awake} label={t.preflight.awake} detail={awake ? t.preflight.awakeOk : 'wakeLock' in navigator ? t.preflight.awakeRefused : t.preflight.awakeNo} />
        <Row ok={offline === 'local' || offline === 'ready'} label={t.preflight.offline}
          detail={{ local: t.preflight.offlineLocal, ready: t.preflight.offlineReady, saving: t.preflight.offlineSaving, off: t.preflight.offlineOff }[offline]} />
        <Row ok={joined > 0} label={t.preflight.ergs} detail={t.preflight.ergsN(joined)} />
        <button className="btn big gold" style={{ alignSelf: 'center' }} onClick={onClose}>{t.preflight.close}</button>
      </div>
    </div>
  );
}
