// One picture per objective at most, under the call: the ghost reindeer's pulsing light
// (Ghost Rhythm), a big snowflake when "EASY!" has been called (Freeze!), or the quiz question
// with its four answers and their rates (Quiz Row), the Tug of War rope, the crew's snowball,
// or Micro Mayhem's hint and burning fuse.
import type { RoundVisual } from '../../game/types';
import { QuickField, isQuickVisual } from './QuickField';

export function RoundVisualView({ visual, avatars = {} }: { visual?: RoundVisual; avatars?: Record<number, string> }) {
  if (!visual) return null;
  if (isQuickVisual(visual)) return <QuickField visual={visual} avatars={avatars} />;
  if (visual.kind === 'ghost') {
    // Bright at the catch, fading through the stroke: row so your catch lands on the flash.
    const glow = Math.max(0, 1 - visual.phase * 2.5);
    // The ghost slides forward on the recovery and back on the drive (drive ≈ first third).
    const pos = visual.phase < 0.33 ? visual.phase / 0.33 : 1 - (visual.phase - 0.33) / 0.67;
    return (
      <div className="ghost-row">
        <div className="ghost-track">
          <span className="ghost" style={{ left: `${10 + pos * 70}%` }}>👻🦌</span>
        </div>
        <span className="ghost-light" style={{ opacity: 0.25 + 0.75 * glow, transform: `scale(${1 + glow * 0.5})` }} />
      </div>
    );
  }
  if (visual.kind === 'quiz') {
    return (
      <div className="quiz">
        <div className="quiz-q">{visual.question}</div>
        <div className="quiz-answers">
          {visual.answers.map((a, i) => (
            <div key={i} className={`quiz-a quiz-a${i} ${visual.reveal === null ? '' : visual.reveal === i ? 'right' : 'wrong'}`}>
              <span className="quiz-shape">{QUIZ_SHAPES[i]} {String.fromCharCode(65 + i)}</span>
              <span className="quiz-text">{a.text}</span>
              <span className="quiz-rate">{a.rate}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (visual.kind === 'tug') {
    // The rope runs across the screen; the cracker slides to the side that is pulling better.
    return (
      <div className="tug">
        <span className="tug-side">{visual.left}</span>
        <div className="tug-rope">
          <div className="tug-mid" />
          <span className={`tug-cracker ${visual.snapped ? 'snap' : ''}`} style={{ left: `${50 + visual.pos * 45}%` }}>
            {visual.snapped ? '💥' : '🎁'}
          </span>
        </div>
        <span className="tug-side">{visual.right}</span>
      </div>
    );
  }
  if (visual.kind === 'snowball') {
    // The crew's snowball grows as it rolls towards Santa's sleigh.
    const p = Math.max(0, Math.min(1, visual.progress));
    return (
      <div className="snowball-row">
        <div className="snowball-track">
          <span className="snowball" style={{ left: `${p * 88}%`, fontSize: `${4 + p * 4}vh`, transform: `translate(-50%, -50%) rotate(${p * 720}deg)` }}>⚪</span>
        </div>
        <span className={`snowball-sleigh ${p >= 1 ? 'arrived' : ''}`}>🛷🎅</span>
      </div>
    );
  }
  if (visual.kind === 'micro') {
    // The word is the big call above; here: what it means, and the fuse burning down to the bang.
    const f = Math.max(0, Math.min(1, visual.fuse));
    return (
      <div className={`micro ${visual.boss ? 'boss' : ''}`}>
        <div className="micro-hint">
          {visual.team && <span className="micro-tag">🎁 TEAM</span>}
          {visual.hint}
        </div>
        <div className="micro-fuse">
          <div className={`micro-fuse-cord ${f < 0.3 ? 'low' : ''}`} style={{ width: `${f * 100}%` }} />
          {f > 0 && <span className="micro-spark" style={{ left: `${f * 100}%` }}>✨</span>}
          <span className="micro-bang">{f > 0 ? '🧨' : '💥'}</span>
        </div>
      </div>
    );
  }
  return visual.kind === 'freeze' && visual.frozen ? <div className="freeze-flake">❄️</div> : null;
}

/** Kahoot-style shapes, so the answers are easy to tell apart from across the room. */
const QUIZ_SHAPES = ['▲', '◆', '●', '■'];
