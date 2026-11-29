import type { GameMachine, Settings as S } from '../../game/machine';
import { t } from '../../i18n';
import { listVoices } from '../../audio/voice';

interface Props {
  game: GameMachine;
  onChange: () => void;
}

export function Settings({ game, onChange }: Props) {
  const s = game.settings;
  const set = (patch: Partial<S>) => {
    game.updateSettings(patch);
    onChange();
  };
  const Opt = <K extends keyof S>({ k, v, label }: { k: K; v: S[K]; label: string }) => (
    <button className={`btn big ${s[k] === v ? 'active' : ''}`} onClick={() => set({ [k]: v } as Partial<S>)}>{label}</button>
  );
  const voices = listVoices();
  return (
    <div className="screen">
      <h1 className="heading">{t.settings.heading}</h1>
      <div className="settings">
        <div className="label">{t.settings.length}</div>
        <div className="opts">
          {(['quick', 'session', 'long'] as const).map((v) => <Opt key={v} k="length" v={v} label={t.settings.lengths[v]} />)}
        </div>

        <div className="label">{t.settings.rounds}</div>
        <div className="opts">
          <button className="btn big active">🎯 {t.hitTheRate.name}</button>
          <span className="note">{t.settings.roundsLater}</span>
        </div>

        <div className="label">{t.settings.difficulty}</div>
        <div className="opts">
          {(['easy', 'normal', 'hard'] as const).map((v) => <Opt key={v} k="difficulty" v={v} label={t.settings.difficulties[v]} />)}
        </div>

        <div className="label">{t.settings.voice}</div>
        <div className="opts">
          <Opt k="voiceOn" v={true} label={t.settings.on} />
          <Opt k="voiceOn" v={false} label={t.settings.off} />
          <select value={s.voiceName} onChange={(e) => set({ voiceName: e.target.value })}>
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
          <span className="note">{t.settings.musicHint}</span>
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
      </div>
      <div className="press">{t.settings.start}</div>
    </div>
  );
}
