// The team cup: one big trophy beside the lanes that fills with gold while rowers are on target,
// faster the more of them are on target. Full: it flashes, the room cheers and it starts again.
// Drawn in the same style as the characters (flat shapes, dark outline).
import type { GameMachine } from '../../game/machine';
import { t } from '../../i18n';

const INK = '#0b1633';
// The inside of the bowl, where the gold rises.
const BOWL = 'M14 10 H86 V44 Q86 92 50 96 Q14 92 14 44Z';
const TOP = 10;
const BOTTOM = 96;

export function TeamCup({ game }: { game: GameMachine }) {
  const full = game.now < game.cupFullUntil;
  const level = full ? 1 : game.cup;
  const y = BOTTOM - (BOTTOM - TOP) * level;
  return (
    <div className={`team-cup ${full ? 'full' : ''}`} aria-label={t.cup.label}>
      <div className="team-cup-count">{game.cupsFilled > 0 ? `×${game.cupsFilled}` : '\u00a0'}</div>
      <svg viewBox="-8 0 116 160" preserveAspectRatio="xMidYMax meet">
        <defs>
          <clipPath id="team-cup-bowl"><path d={BOWL} /></clipPath>
        </defs>
        {/* handles */}
        <path d="M14 22 Q-4 22 -2 42 Q0 60 20 66" fill="none" stroke={INK} strokeWidth={11} strokeLinecap="round" />
        <path d="M86 22 Q104 22 102 42 Q100 60 80 66" fill="none" stroke={INK} strokeWidth={11} strokeLinecap="round" />
        <path d="M14 22 Q-4 22 -2 42 Q0 60 20 66" fill="none" stroke="#c9ced9" strokeWidth={5} strokeLinecap="round" />
        <path d="M86 22 Q104 22 102 42 Q100 60 80 66" fill="none" stroke="#c9ced9" strokeWidth={5} strokeLinecap="round" />
        {/* stem and base */}
        <path d="M42 94 H58 L62 124 H38Z" fill="#c9ced9" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <rect x={22} y={124} width={56} height={12} rx={4} fill="#c9ced9" stroke={INK} strokeWidth={3} />
        <rect x={14} y={136} width={72} height={16} rx={5} fill="#8a93a8" stroke={INK} strokeWidth={3} />
        {/* empty bowl, then the gold rising inside it */}
        <path d={BOWL} fill="rgba(255,255,255,0.14)" />
        <g clipPath="url(#team-cup-bowl)">
          <rect x={0} y={y} width={100} height={BOTTOM - y + 2} fill="#f3d43d" />
          <rect x={58} y={y} width={42} height={BOTTOM - y + 2} fill="#e0b52a" />
          {level > 0.02 && level < 1 && <path d={`M14 ${y} Q32 ${y - 4} 50 ${y} T86 ${y}`} fill="none" stroke="#fff6c2" strokeWidth={3} />}
        </g>
        <path d={BOWL} fill="none" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
        <path d="M22 18 V40" stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity={0.45} />
      </svg>
    </div>
  );
}
