// The app shell: creates the game, runs the 10 Hz game loop, handles the coach's keyboard,
// plays sounds/voice from the game's effects, and shows the screen for the current phase.
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { parseUrlFlags } from '../config';
import { ErgManager } from '../erg/manager';
import { SLOTS, type Slot } from '../erg/types';
import { GameMachine } from '../game/machine';
import type { Effect } from '../game/types';
import { setMusicLevel, setRoom, setUserMix, volumes } from '../audio/mixer';
import { setMusicStyle } from '../audio/music';
import { playSfx, startJingle, stopJingle } from '../audio/sfx';
import { loadSamples } from '../audio/samples';
import { startBeat, stopBeat } from '../audio/beat';
import { primeVoice, preloadVoice, say, setVoice, setVoicePack, stopVoice, voiceBusy } from '../audio/voice';
import { t } from '../i18n';
import { DebugOverlay } from './components/DebugOverlay';
import { ManualPanel } from './components/ManualPanel';
import { Fjord } from './components/Fjord';
import { Snow } from './components/Snow';
import { Intro, Countdown } from './screens/Intro';
import { Leaderboard } from './screens/Leaderboard';
import { Live } from './screens/Live';
import { Lobby } from './screens/Lobby';
import { Podium, csvFileName } from './screens/Podium';
import { Result } from './screens/Result';
import { Settings } from './screens/Settings';
import { Sleigh, Warmup } from './screens/Breaks';
import { Title } from './screens/Title';
import { setWakeLockActive } from './wakeLock';
import { saveProgress, load, loadBaselines, loadBests, save, saveBaselines, saveBests, saveLastGame } from './storage';
import { resultsCsv } from '../game/csv';

export function App() {
  const flags = useMemo(() => parseUrlFlags(window.location.search), []);
  const gameRef = useRef<GameMachine>(null as unknown as GameMachine);
  const ergsRef = useRef<ErgManager>(null as unknown as ErgManager);
  if (!gameRef.current) {
    const g = new GameMachine({ fast: flags.fast });
    g.voiceBusy = voiceBusy;
    load(g);
    g.bests = loadBests();
    g.knownBaselines = loadBaselines();
    for (const s of flags.simSlots) g.setSlot(s as Slot, { mode: 'bot' });
    gameRef.current = g;
    ergsRef.current = new ErgManager(g);
    ergsRef.current.sampleRate = g.settings.pm5SampleRate; // used when a PM5 connects
    ergsRef.current.pm5Rate = g.settings.rateSource === 'pm5';
    ergsRef.current.sync();
  }
  const game = gameRef.current;
  if (import.meta.env.DEV) (window as unknown as { __game: GameMachine }).__game = game; // handy for debugging
  const ergs = ergsRef.current;
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const [debug, setDebug] = useState(flags.debug);
  // The key list is for the coach: shown on the set-up screens, hidden while people row (H shows it).
  const [keysShown, setKeysShown] = useState(false);
  const [jingleWanted, setJingleWanted] = useState(false);

  const changed = () => {
    ergs.setSampleRate(game.settings.pm5SampleRate);
    ergs.setRateSource(game.ergRateSource);
    ergs.sync();
    save(game);
    setVoice(game.settings.voiceName);
    setVoicePack(game.settings.voicePack);
    preloadVoice();
    setRoom(game.settings.room);
    redraw();
  };

  // ---- Effects from the game: sounds, voice, music level ----
  const runEffect = (e: Effect) => {
    if (e.kind === 'sfx') playSfx(e.name);
    else if (e.kind === 'voice') game.settings.voiceOn && say(e.text, e.interrupt);
    else if (e.kind === 'music') {
      // Level 0 music: our own little jingle in the lobby. Spotify control arrives in milestone 5.
      setJingleWanted(e.level === 'normal' && (game.phase === 'lobby' || game.phase === 'settings'));
      setMusicLevel(e.level === 'loud' ? volumes.jingle * 1.5 : e.level === 'duck' ? volumes.jingle * 0.3 : volumes.jingle);
    }
  };

  const { musicOn, sfxOn, musicVolume, sfxVolume, musicStyle } = game.settings;
  const paused = game.paused;
  // The player's mix from Settings: music and effects each on/off with their own volume.
  useEffect(() => {
    setUserMix({ musicOn, musicVolume: musicVolume / 100, sfxOn, sfxVolume: sfxVolume / 100 });
  }, [musicOn, musicVolume, sfxOn, sfxVolume]);
  useEffect(() => {
    if (jingleWanted && musicOn && !paused) {
      setMusicStyle(musicStyle);
      startJingle();
    } else stopJingle();
  }, [jingleWanted, musicOn, paused, musicStyle]);
  useEffect(() => { setMusicStyle(musicStyle); }, [musicStyle]);

  // Rowing music: from the warm-up to the end of each objective, on the beat of the target rate.
  const beatPhase = ['warmup', 'sleigh', 'intro', 'countdown', 'live'].includes(game.phase);
  useEffect(() => {
    if (!(beatPhase && musicOn && !paused)) { stopBeat(); return; }
    startBeat(() => {
      const g = gameRef.current;
      const it = g.intent();
      const v = g.phase === 'live' ? g.round?.visual?.() : undefined;
      return {
        rate: it.targetRate,
        hush: !!it.pause || (v?.kind === 'freeze' && v.frozen),
        sparkle: g.inSync || g.rowingInSync,
        finale: g.phase === 'live' && (g.liveRemainingS <= 10 || g.rowingInSync),
      };
    });
    return () => stopBeat();
  }, [beatPhase, musicOn, paused]);

  useEffect(() => {
    if (game.phase === 'countdown') stopVoice();
    if (game.phase === 'intro' && game.round && game.settings.voiceOn && !game.settings.training) {
      const r = game.round;
      primeVoice(game.isBonusRound ? t.bonus.voice : `${r.name}! ${r.rule}`);
    }
  }, [game.phase, game.round]);

  // Save the results as soon as the podium starts, in case nobody clicks "Save results".
  const phase = game.phase;
  useEffect(() => {
    if (phase === 'podium' || phase === 'result') saveProgress(game);
    if (phase === 'podium' && game.history.length) saveLastGame(resultsCsv(game), csvFileName(game));
    // Personal bests change after each objective and at the podium.
    if (phase === 'result' || phase === 'podium') saveBests(game.bests);
    // A finished warm-up: remember everyone's numbers for a game without warm-up.
    if (phase === 'intro' || phase === 'sleigh') saveBaselines(game.knownBaselines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ---- Never die mid-game ----
  // Keep the laptop screen awake from the lobby to the podium (a sleeping screen mid-game ruins the night),
  // and ask before the tab is closed or reloaded while a game is running.
  const awake = phase !== 'title';
  const inGame = game.inGame;
  useEffect(() => {
    if (!awake) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const grab = async () => {
      try {
        if (document.visibilityState === 'visible' && 'wakeLock' in navigator) {
          lock = await navigator.wakeLock.request('screen');
          setWakeLockActive(true);
          lock.addEventListener('release', () => setWakeLockActive(false));
          if (stopped) void lock.release();
        }
      } catch {
        setWakeLockActive(false); // not allowed here: the pre-flight check says so
      }
    };
    void grab();
    // The browser drops the lock when the tab is hidden: take it again when it comes back.
    const onVis = () => { if (document.visibilityState === 'visible') void grab(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => {});
    };
  }, [awake]);
  useEffect(() => {
    if (!inGame) return;
    const onLeave = (ev: BeforeUnloadEvent) => { ev.preventDefault(); ev.returnValue = ''; };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [inGame]);

  // ---- The game loop: 10 times a second ----
  useEffect(() => {
    setVoice(game.settings.voiceName);
    setVoicePack(game.settings.voicePack);
    setRoom(game.settings.room);
    const id = window.setInterval(() => {
      const now = performance.now();
      ergs.setRateSource(game.ergRateSource); // Micro Mayhem: no waiting for the PM5's rate
      ergs.step(now);
      game.tick(now);
      game.drainEffects().forEach(runEffect);
      redraw();
    }, 100);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Coach keyboard ----
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.repeat && !ev.key.startsWith('Arrow')) return;
      loadSamples(); // sound is allowed after a key press: get the transition sounds ready
      preloadVoice(); // and the announcer's recorded lines
      const el = ev.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) {
        if (ev.key === 'Escape' || ev.key === 'Enter') el.blur();
        if ((el as HTMLInputElement).type !== 'range' && (el as HTMLInputElement).type !== 'checkbox') return;
      }
      // A button, link or tile the coach moved to with Tab handles its own SPACE
      // and Enter: SPACE adds the event under the ring instead of starting the game. After a mouse click
      // there is no ring, so SPACE still means "next" as usual.
      if ((ev.key === ' ' || ev.key === 'Enter') && el && el === tabFocused && el.closest?.('button, a[href], [role="button"]')) return;
      const k = ev.key;
      const manualAt = SLOTS.find((s) => ergs.manual(s));
      const manual = manualAt ? ergs.manual(manualAt) : null;
      const before = game.phase;
      switch (k.toLowerCase()) {
        case ' ':
          ev.preventDefault();
          game.press('space');
          break;
        case 'p':
          game.press('pause');
          // Paused: silence the voice and music so the coach can talk to the room.
          if (game.paused) {
            stopVoice();
            setMusicLevel(0);
          } else {
            setMusicLevel(volumes.jingle);
          }
          break;
        case 's': game.press('skip'); break;
        case 'escape':
          // A held key repeats: ignore repeats so ending a game always takes two real presses.
          if (ev.repeat) break;
          stopVoice(); game.press('escape'); break;
        case 'm': game.updateSettings({ musicOn: !game.settings.musicOn }); save(game); break;
        case 'v':
          game.updateSettings({ voiceOn: !game.settings.voiceOn });
          if (!game.settings.voiceOn) stopVoice();
          save(game);
          break;
        case 'd': setDebug((d) => !d); break;
        case 'h': setKeysShown((k) => !k); break;
        case 'f':
          if (document.fullscreenElement) void document.exitFullscreen();
          else void document.documentElement.requestFullscreen?.();
          break;
        case '1': case '2': case '3': case '4': case '5': case '6': case '7': case '8':
          // Lobby only, and never on a real PM5 (that would drop its Bluetooth connection).
          if (game.phase === 'lobby' && game.slotInfo(Number(k) as Slot).mode !== 'pm5') {
            const slot = Number(k) as Slot;
            game.setSlot(slot, { mode: game.slotInfo(slot).mode === 'bot' ? 'off' : 'bot' });
            changed();
          }
          break;
        // Manual rower keys
        case 'arrowup': if (manual) { ev.preventDefault(); manual.manual.rate = Math.min(36, manual.manual.rate + 1); } break;
        case 'arrowdown': if (manual) { ev.preventDefault(); manual.manual.rate = Math.max(16, manual.manual.rate - 1); } break;
        case 'arrowright': if (manual) manual.manual.powerW = Math.min(400, manual.manual.powerW + 10); break;
        case 'arrowleft': if (manual) manual.manual.powerW = Math.max(40, manual.manual.powerW - 10); break;
        case 'e': if (manual) manual.manual.easy = true; break;
        case 'r': if (manual) manual.manual.rowing = !manual.manual.rowing; break;
      }
      if (before === 'title' && game.phase === 'lobby') setJingleWanted(true);
      game.drainEffects().forEach(runEffect);
      redraw();
    };
    const onUp = (ev: KeyboardEvent) => {
      if (ev.key.toLowerCase() === 'e') {
        for (const s of SLOTS) {
          const m = ergs.manual(s);
          if (m) m.manual.easy = false;
        }
      }
    };
    // Which element got its focus from the keyboard (Tab), not from a mouse click or touch.
    let tabFocused: Element | null = null;
    let byKeyboard = false;
    const onPointer = () => { byKeyboard = false; tabFocused = null; };
    const onTabKey = (ev: KeyboardEvent) => { if (ev.key === 'Tab') byKeyboard = true; };
    const onFocus = (ev: FocusEvent) => { tabFocused = byKeyboard ? (ev.target as Element) : null; };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onTabKey, true);
    window.addEventListener('focusin', onFocus, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onTabKey, true);
      window.removeEventListener('focusin', onFocus, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const manualSlot = SLOTS.find((s) => ergs.manual(s));
  const manual = manualSlot ? ergs.manual(manualSlot) : null;

  let screen: React.ReactNode;
  switch (game.phase) {
    case 'title': screen = <Title onStart={() => { game.press('space'); setJingleWanted(true); game.drainEffects().forEach(runEffect); redraw(); }} />; break;
    case 'lobby': screen = <Lobby game={game} ergs={ergs} onChange={changed} />; break;
    case 'settings': screen = <Settings game={game} onChange={changed} />; break;
    case 'warmup': screen = <Warmup game={game} />; break;
    case 'sleigh': screen = <Sleigh game={game} />; break;
    case 'intro': screen = <Intro game={game} />; break;
    case 'countdown': screen = <Countdown game={game} />; break;
    case 'live': screen = <Live game={game} ergs={ergs} onReconnect={(slot) => void ergs.pm5(slot)?.reconnect().catch(() => {})} />; break;
    case 'result': screen = <Result game={game} key={`res-${game.roundIndex}`} />; break;
    case 'leaderboard': screen = <Leaderboard game={game} key={`lb-${game.roundIndex}`} />; break;
    case 'podium': screen = <Podium game={game} onAgain={() => { game.press('escape'); redraw(); }} />; break;
  }

  return (
    <>
      <div className={`stage stage-${phase}`}><Fjord /></div>
      <Snow count={phase === 'live' ? 20 : 80} />
      <div key={game.phase} style={{ display: 'contents' }}>{screen}</div>
      {game.paused && (
        <div className="pause">
          <div>
            <h1>{t.round.paused}</h1>
            <p>{t.round.pausedHint}</p>
            {game.phase === 'live' && <div className="coach-actions">
              {(['replay','void','bank'] as const).map((action, i) => <button key={action} className="btn" onClick={() => {
                game.decide(action); setMusicLevel(volumes.jingle); redraw();
              }}>{['Replay event','Void event','Finish & count points'][i]}</button>)}
            </div>}
          </div>
        </div>
      )}
      {game.escArmed && <div className="esc-confirm">⚠️ {t.round.escAgain}</div>}
      {manual && <ManualPanel sim={manual} onChange={redraw} />}
      {debug && <DebugOverlay game={game} ergs={ergs} now={performance.now()} onChange={redraw} />}
      {(keysShown || (['title', 'lobby', 'settings'] as string[]).includes(game.phase)) && <div className="keys-hint">{t.keys}</div>}
    </>
  );
}
