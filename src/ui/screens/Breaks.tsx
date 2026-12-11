// The warm-up (measures everyone's normal stroke, not scored) and the Sleigh break (easy rowing,
// pairs swap). Both show each lane with who is rowing and a simple rate-20 tuner.
import { config } from '../../config';
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';
import { callStyle, colourVar } from '../theme';
import { Tuner } from '../components/Tuner';
import { layoutProps } from '../layout';
import { MIN_BASELINE_STROKES } from '../../game/baseline';
import { Avatar } from '../components/Avatar';
import { rateOf } from '../../game/rounds/common';
import { ObjectiveIcon } from '../components/ObjectiveIcon';

function Lanes({ game, target, showTuner }: { game: GameMachine; target: number; showTuner: boolean }) {
  const lanes = layoutProps(game.activeSlots.length, game.settings.layout);
  return (
    <div className={`lanes ${lanes.className}`} style={lanes.style}>
      {game.activeSlots.map((slot) => {
        const p = game.slotInfo(slot);
        const st = game.lastStroke[slot];
        const fresh = st && game.now - st.t < 5000;
        const rate = fresh ? rateOf(st) : undefined;
        const persons = game.persons(slot);
        const other = persons.length > 1 ? persons[(p.rower + 1) % 2] : undefined;
        const tol = config.tolerance.easy;
        const status = rate === undefined ? 'idle' : Math.abs(rate - target) <= tol ? 'on' : 'close';
        return (
          <div key={slot} className={`lane ${status}`} style={colourVar(slot)}>
            <div className="lane-head">
              <span className="lane-num">{slot}</span>
              <span className="avatar"><Avatar id={p.avatar} /></span>
              <span className="nm">{t.warmup.rowing(game.rowerName(slot))}</span>
              {/* Tells the coach when it is safe to skip the rest of the warm-up. */}
              {game.phase === 'warmup' && game.warmupStrokes(slot) >= MIN_BASELINE_STROKES && (
                <span className="measured">{t.warmup.measured}</span>
              )}
            </div>
            {game.phase === 'warmup' && other && !game.warmupSwapped && <div className="lane-badge">{t.warmup.next(other)}</div>}
            {game.phase === 'sleigh' && other && <div className="lane-badge swap">{t.sleigh.swap} {t.sleigh.nowRowing(game.rowerName(slot))}</div>}
            <div className="lane-main">
              <span className="lane-rate">{rate ?? '–'}</span>
              <span className="lane-unit">{t.round.rate}</span>
            </div>
            {showTuner && <Tuner gauge={{ kind: 'rate', value: rate, target, tolerance: tol, closeBand: config.closeBandSpm, span: 5 }} />}
          </div>
        );
      })}
    </div>
  );
}

export function Warmup({ game }: { game: GameMachine }) {
  const left = Math.max(0, game.warmupDurationS - game.phaseElapsedS);
  return (
    <div className="screen live">
      <div className="intro-round">{t.warmup.heading} · {t.warmup.hint}</div>
      <h1 className="call" style={callStyle(t.warmup.call, 92, 15)}>{t.warmup.call}</h1>
      <div className="timebar"><div style={{ width: `${(left / game.warmupDurationS) * 100}%` }} /></div>
      <Lanes game={game} target={20} showTuner />
      <div className="hint">{t.warmup.skip}</div>
    </div>
  );
}

export function Sleigh({ game }: { game: GameMachine }) {
  const left = Math.max(0, game.sleighDurationS - game.phaseElapsedS);
  return (
    <div className="screen live">
      <div className="intro-round">{t.sleigh.heading}</div>
      <h1 className="call" style={{ fontSize: '15vh' }}>{game.anyPairs ? `${t.sleigh.swap} 🔄` : t.sleigh.call}</h1>
      <div className="timebar"><div style={{ width: `${(left / game.sleighDurationS) * 100}%` }} /></div>
      <div className="sleigh-pic"><ObjectiveIcon id="sleigh" /><Avatar id="reindeer" /><Avatar id="reindeer" /></div>
      <Lanes game={game} target={18} showTuner={false} />
      <div className="hint">{t.sleigh.next}</div>
    </div>
  );
}
