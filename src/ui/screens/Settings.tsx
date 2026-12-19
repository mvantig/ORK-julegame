import { useLayoutEffect, useRef, useState } from 'react';
import { config } from '../../config';
import type { GameMachine, Settings as S } from '../../game/machine';
import { createRound, MODE_ICON, objective, OBJECTIVES } from '../../game/rounds';
import { ObjectiveIcon } from '../components/ObjectiveIcon';
import { hasEvent, parseItem, READY_SESSIONS } from '../../game/session';
import { SessionBuilder } from './SessionBuilder';
import { t } from '../../i18n';
import { listVoices } from '../../audio/voice';
import { playSfx } from '../../audio/sfx';
import type { ErgLab } from '../../erglab/recorder';
import { downloadBlob } from '../storage';

interface Props {
  game: GameMachine;
  onChange: () => void;
  /** ErgLab, for its switches and buttons under More options. */
  lab?: ErgLab;
}

/** The big "What kind of night?" cards. My session lives under More options. */
const QUICK_KINDS = ['random', 'beginner', 'christmasMix', 'crewNight', 'headToHead', 'techniqueToolbox', 'coxCalls', 'arcadeNight'];

const nameOf = (id: string) => {
  const e = objective(id);
  if (!e) return id;
  return <><ObjectiveIcon id={id} fallback={e.icon ?? e.make({}).icon} className="inline" /> {e.name ?? e.make({}).name}</>;
};

export function Settings({ game, onChange, lab }: Props) {
  const s = game.settings;
  // Three big questions first; everything else sits behind "More options".
  const [more, setMore] = useState(false);
  // The full-screen "Build my own" builder.
  const [building, setBuilding] = useState(false);
  // A saved session waiting for its second "Delete" tap.
  const [delAsk, setDelAsk] = useState('');
  // "Delete all ErgLab data" waits for a second tap.
  const [labDelAsk, setLabDelAsk] = useState(false);
  const set = (patch: Partial<S>) => {
    game.updateSettings(patch);
    onChange();
  };
  const Opt = <K extends keyof S>({ k, v, label }: { k: K; v: S[K]; label: string }) => (
    <button className={`btn ${s[k] === v ? 'active' : ''}`} onClick={() => set({ [k]: v } as Partial<S>)}>{label}</button>
  );
  // Shrink everything a little until the three questions and the switches fit without scrolling,
  // so nothing hides under the start button on a smaller or squarer laptop screen.
  const mainRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const el = mainRef.current;
    if (!el || more || building) return;
    if (el.scrollHeight > el.clientHeight + 1 && fit > 0.6) setFit((f) => Math.max(0.6, f * 0.94));
  });
  useLayoutEffect(() => {
    const reset = () => setFit(1);
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);
  const voices = listVoices();
  const plan = game.preparePlan();
  const secs = game.planDurationS(plan);
  const objectives = plan.filter((i) => i.kind === 'objective').length;
  const players = Math.max(1, game.activeSlots.length);
  const togglePool = (id: string) =>
    set({ pool: s.pool.includes(id) ? s.pool.filter((x) => x !== id) : [...s.pool, id] });

  if (building) return <SessionBuilder game={game} onChange={onChange} onClose={() => setBuilding(false)} />;

  // Saved sessions: their own big cards, with the events count and rough length.
  // Timed exactly as the game would play it: with the players who have joined, warm-up and leaderboards included.
  const savedLen = (items: string[]) => Math.round(game.planDurationS(items) / 60);
  const openBuilder = () => {
    // Start a new session unless one of your own is already picked.
    if (s.order !== 'mine') set({ order: 'mine', myItems: [], myName: '' });
    setBuilding(true);
  };
  const buildActive = s.order === 'mine' && !s.mySessions.some((x) => x.name === s.myName);

  return (
    <div className="screen settings-screen" style={more || fit === 1 ? undefined : { ['--fit' as string]: fit }}>
      <h1 className="heading">{t.settings.heading}</h1>
      <div className="settings-cols">
        <div className="settings-main" ref={mainRef}>
        <div className="quick">
          <div className="quick-q">{t.settings.quick.kind}</div>
          <div className="kind-cards">
            {QUICK_KINDS.map((k) => (
              <button key={k} className={`kind-card ${s.order === k ? 'active' : ''}`} onClick={() => set({ order: k })}>
                <span className="kind-icon">{t.settings.quick.kinds[k].icon}</span>
                <span className="kind-name">{t.settings.quick.kinds[k].name}</span>
                <span className="kind-line">{t.settings.quick.kinds[k].line}</span>
              </button>
            ))}
            {s.mySessions.map((x) => {
              const active = s.order === 'mine' && s.myName === x.name;
              return (
                <div key={x.name} className="kind-wrap">
                  <button className={`kind-card mine ${active ? 'active' : ''}`} onClick={() => set({ order: 'mine', myItems: [...x.items], myName: x.name })}>
                    <span className="kind-icon">⭐</span>
                    <span className="kind-name">{x.name}</span>
                    <span className="kind-line">{t.settings.quick.savedLine(x.items.filter((i) => parseItem(i).id !== 'sleigh').length, savedLen(x.items))}</span>
                  </button>
                  <span className="kind-actions">
                    <button className="seg" title={t.settings.quick.edit} onClick={() => { set({ order: 'mine', myItems: [...x.items], myName: x.name }); setBuilding(true); }}>✏️</button>
                    <button
                      className={`seg del ${delAsk === x.name ? 'ask' : ''}`}
                      title={t.settings.quick.del}
                      onClick={() => {
                        if (delAsk !== x.name) return setDelAsk(x.name);
                        setDelAsk('');
                        const left = s.mySessions.filter((m) => m.name !== x.name);
                        set(active ? { mySessions: left, order: 'random', myItems: [], myName: '' } : { mySessions: left });
                      }}
                    >{delAsk === x.name ? t.settings.quick.delSure : '🗑'}</button>
                  </span>
                </div>
              );
            })}
            <button className={`kind-card build ${buildActive ? 'active' : ''}`} onClick={openBuilder}>
              <span className="kind-icon">{t.settings.quick.kinds.build.icon}</span>
              <span className="kind-name">{t.settings.quick.kinds.build.name}</span>
              <span className="kind-line">{t.settings.quick.kinds.build.line}</span>
            </button>
          </div>
          <div className="quick-row">
            <div>
              <div className="quick-q">{t.settings.quick.long}</div>
              {s.order === 'random' ? (
                <div className="quick-opts">
                  {[10, 20, 30].map((m) => (
                    <button key={m} className={`btn big ${s.gameMinutes === m ? 'active' : ''}`} onClick={() => set({ gameMinutes: m })}>{t.settings.minutes(m)}</button>
                  ))}
                </div>
              ) : (
                <div className="quick-fixed">{t.settings.quick.fixedLength(Math.round(secs / 60))}</div>
              )}
            </div>
            <div>
              <div className="quick-q">{t.settings.quick.hard}</div>
              <div className="quick-opts">
                {(['easy', 'normal', 'hard'] as const).map((v) => (
                  <button key={v} className={`btn big ${s.difficulty === v ? 'active' : ''}`} onClick={() => set({ difficulty: v })}>{t.settings.quick.hardness[v]}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="quick-row three">
            <div>
              <div className="quick-q">{t.settings.quick.warmup}</div>
              <div className="quick-opts">
                {[true, false].map((v) => (
                  <button key={String(v)} className={`btn big ${s.warmup === v ? 'active' : ''}`} onClick={() => set({ warmup: v })}>{t.settings.quick.warmupOpts[v ? 'on' : 'off']}</button>
                ))}
                {!s.warmup && <span className="quick-note">{t.settings.quick.warmupOffNote}</span>}
              </div>
            </div>
            <div>
              <div className="quick-q">{t.settings.quick.double}</div>
              <div className="quick-opts">
                {[true, false].map((v) => (
                  <button key={String(v)} className={`btn big ${s.finalDouble === v ? 'active' : ''}`} onClick={() => set({ finalDouble: v })}>{t.settings.quick.doubleOpts[v ? 'on' : 'off']}</button>
                ))}
              </div>
            </div>
            <div>
              <div className="quick-q">{t.settings.quick.cup}</div>
              <div className="quick-opts">
                {[true, false].map((v) => (
                  <button key={String(v)} className={`btn big ${s.teamCup === v ? 'active' : ''}`} onClick={() => set({ teamCup: v })}>{t.settings.quick.cupOpts[v ? 'on' : 'off']}</button>
                ))}
              </div>
            </div>
          </div>
          <button className="btn more-btn" onClick={() => setMore(!more)}>{more ? t.settings.quick.less : t.settings.quick.more}</button>
        </div>
        {more && (
        <div className="settings">
          <div className="label">{t.settings.order}</div>
          <div className="opts">
            {['random', ...Object.keys(READY_SESSIONS)].map((v) => <Opt key={v} k="order" v={v} label={t.settings.orders[v]} />)}
          </div>

          {s.order === 'random' && (
            <>
              <div className="label">{t.settings.length}</div>
              <div className="opts">
                <input
                  type="range" min={config.gameMinutes.min} max={config.gameMinutes.max} step={config.gameMinutes.step}
                  value={s.gameMinutes} onChange={(e) => set({ gameMinutes: Number(e.target.value) })}
                />
                <b>{t.settings.minutes(s.gameMinutes)}</b>
              </div>
              <div className="label">{t.settings.objectiveLength}</div>
              <div className="opts">
                {(['short', 'normal', 'long'] as const).map((v) => <Opt key={v} k="objectiveLength" v={v} label={t.settings.objectiveLengths[v]} />)}
              </div>
              <div className="label">{t.settings.sleighEvery}</div>
              <div className="opts">
                {[3, 0].map((v) => <Opt key={v} k="sleighEvery" v={v} label={t.settings.sleighEveryOpts(v)} />)}
              </div>
              <div className="label">{t.settings.pool}</div>
              <div className="opts chips">
                {OBJECTIVES.map((o) => (
                  <button
                    key={o.id}
                    className={`chip ${s.pool.includes(o.id) ? 'active' : ''}`}
                    disabled={players < o.minPlayers}
                    title={`${t.modes[o.mode]} · ${t.efforts[o.effort]}`}
                    onClick={() => togglePool(o.id)}
                  >
                    {nameOf(o.id)}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="label">{t.settings.difficulty}</div>
          <div className="opts">
            {(['easy', 'normal', 'hard'] as const).map((v) => <Opt key={v} k="difficulty" v={v} label={t.settings.difficulties[v]} />)}
          </div>

          <div className="label">{t.settings.voice}</div>
          <div className="opts">
            <Opt k="voiceOn" v={true} label={t.settings.on} />
            <Opt k="voiceOn" v={false} label={t.settings.off} />
          </div>

          <div className="label">{t.settings.voicePick}</div>
          <div className="opts">
            {(['santa', 'announcer', 'computer'] as const).map((v) => <Opt key={v} k="voicePack" v={v} label={t.settings.voicePacks[v]} />)}
            {/* The computer voice says everything for "Computer", and players' names for the others. */}
            <select value={s.voiceName} onChange={(e) => set({ voiceName: e.target.value })}
              title={s.voicePack === 'computer' ? undefined : t.settings.voiceNamesHint} aria-label={t.settings.voiceComputer}>
              <option value="">{t.settings.voiceDefault}</option>
              {voices.map((v) => (
                <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
              ))}
            </select>
          </div>

          <div className="label">{t.settings.music}</div>
          <div className="opts">
            <Opt k="musicOn" v={true} label={t.settings.on} />
            <Opt k="musicOn" v={false} label={t.settings.off} />
            <input type="range" min={0} max={100} step={5} value={s.musicVolume} disabled={!s.musicOn}
              aria-label={`${t.settings.music} ${t.settings.volume}`}
              onChange={(e) => set({ musicVolume: Number(e.target.value) })} />
            <span>{s.musicVolume}%</span>
          </div>

          <div className="label">{t.settings.musicStyle}</div>
          <div className="opts">
            {(['christmas', 'normal'] as const).map((v) => <Opt key={v} k="musicStyle" v={v} label={t.settings.musicStyles[v]} />)}
          </div>

          <div className="label">{t.settings.effects}</div>
          <div className="opts">
            <Opt k="sfxOn" v={true} label={t.settings.on} />
            <Opt k="sfxOn" v={false} label={t.settings.off} />
            <input type="range" min={0} max={100} step={5} value={s.sfxVolume} disabled={!s.sfxOn}
              aria-label={`${t.settings.effects} ${t.settings.volume}`}
              onChange={(e) => set({ sfxVolume: Number(e.target.value) })}
              onPointerUp={() => playSfx('chime')} onKeyUp={() => playSfx('chime')} />
            <span>{s.sfxVolume}%</span>
          </div>

          <div className="label">{t.settings.room}</div>
          <div className="opts">
            {(['home', 'boathouse'] as const).map((v) => <Opt key={v} k="room" v={v} label={t.settings.rooms[v]} />)}
          </div>

          <div className="label">{t.settings.rateSource}</div>
          <div className="opts">
            {(['pm5', 'instant'] as const).map((v) => <Opt key={v} k="rateSource" v={v} label={t.settings.rateSources[v]} />)}
          </div>

          <div className="label">{t.settings.sampleRate}</div>
          <div className="opts">
            {(['500ms', '250ms'] as const).map((v) => <Opt key={v} k="pm5SampleRate" v={v} label={t.settings.sampleRates[v]} />)}
          </div>

          <div className="label">{t.settings.latency}</div>
          <div className="opts">
            <input type="range" min={0} max={500} step={25} value={s.latencyMs} onChange={(e) => set({ latencyMs: Number(e.target.value) })} />
            <span>{s.latencyMs} ms</span>
          </div>

          {lab && (
            <>
              <div className="label">{t.erglab.setting}</div>
              <div className="opts">
                <Opt k="erglab" v={true} label={t.settings.on} />
                <Opt k="erglab" v={false} label={t.settings.off} />
                <span className="note">{t.erglab.hint}</span>
              </div>
              <div className="label">{t.erglab.heartRate}</div>
              <div className="opts">
                <Opt k="erglabHeartRate" v={false} label={t.settings.off} />
                <Opt k="erglabHeartRate" v={true} label={t.settings.on} />
              </div>
              <div className="label" />
              <div className="opts">
                <button className="btn" onClick={() => void lab.file().then((f) => f && downloadBlob(new Blob([f.bytes as BlobPart], { type: 'application/gzip' }), f.name))}>🔬 {t.erglab.save}</button>
                <button className="btn" onClick={() => void lab.allGamesFile().then((f) => f && downloadBlob(new Blob([f.bytes as BlobPart], { type: 'application/x-tar' }), f.name))}>📦 {t.erglab.saveAll}</button>
                <button className={`btn ${labDelAsk ? 'active' : ''}`} onClick={() => {
                  if (!labDelAsk) { setLabDelAsk(true); return; }
                  setLabDelAsk(false);
                  void lab.deleteAll().then(onChange);
                }}>🗑 {labDelAsk ? t.erglab.deleteAsk : t.erglab.deleteAll}</button>
                <span className="note">
                  {lab.summary.sessions ? t.erglab.summary(lab.summary.sessions, lab.summary.waiting) : t.erglab.nothing}
                  {lab.summary.upload && ` · ${t.erglab.uploadState[lab.summary.upload]}`}
                </span>
              </div>
            </>
          )}
        </div>
        )}
        </div>

        {/* The plan for this game, with the time it takes. */}
        <div className="plan">
          <div className="plan-head">
            <b>{t.settings.plan}</b>
            <span>{t.settings.planCount(objectives)} · {t.settings.planTime(Math.floor(secs / 60), Math.round(secs % 60))}</span>
            {s.order === 'random' && <button className="btn" onClick={() => { game.reshufflePlan(); onChange(); }}>🎲</button>}
          </div>
          <ol className="plan-list">
            {s.warmup && <li className="plan-break">🔥 {t.warmup.heading}</li>}
            {plan.map((it, i) =>
              it.kind === 'sleigh' ? (
                <li key={i} className="plan-break"><span><ObjectiveIcon id="sleigh" className="inline" /> {t.settings.sleighItem}</span></li>
              ) : (
                <li key={i}>
                  <span>{nameOf(it.id)}{it.length && it.length !== 'normal' && <span className="plan-len"> · {t.settings.objectiveLengths[it.length]}</span>}{it.swappedFrom && <span className="plan-len"> · {t.settings.swappedFor(createRound(it.swappedFrom, "normal").name)}</span>}</span>
                  <span className="plan-mode" title={t.modes[objective(it.id)?.mode ?? 'solo']}>{MODE_ICON[objective(it.id)?.mode ?? 'solo']}</span>
                </li>
              ),
            )}
          </ol>
          {s.order === 'mine' && !hasEvent(s.myItems) && <div className="note">{t.settings.mineEmpty}</div>}
          {s.order === 'mine' && <button className="btn" onClick={() => setBuilding(true)}>✏️ {t.settings.quick.edit}</button>}
          {READY_SESSIONS[s.order] && <div className="note">{t.settings.readyNote}</div>}
        </div>
      </div>
      {/* Who plays is fixed at Start: say clearly if a joined erg is offline right now. */}
      {game.leftOut.length > 0 && (
        <div className="left-out">{game.readySlots.length ? t.settings.leftOut(game.leftOut) : t.settings.noneReady}</div>
      )}
      <button className="press" disabled={!game.readySlots.length} onClick={() => { game.press('space'); onChange(); }}>{t.settings.start}</button>
    </div>
  );
}
