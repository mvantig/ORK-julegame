// Drawn pictures for the objectives (and the sleigh break), in the same style as the characters in
// Avatar.tsx: flat shapes, light from the top left, a darker shadow side and a dark outline, so they
// read from across the room and look the same on every computer. Size follows the font size.
import type React from 'react';

const INK = '#0b1633';
const S = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
const RED = '#e5262f';
const RED_D = '#b81c24';
const GOLD = '#f3d43d';
const GOLD_D = '#e0b52a';
const GREEN = '#22a35a';
const GREEN_D = '#17803f';
const SNOW = '#f7f9ff';
const SNOW_D = '#cfd8ee';
const ICE = '#8fd3ff';
const ICE_D = '#4fb4ff';
const WOOD = '#c98a4f';
const WOOD_D = '#a8703c';

const Eyes = ({ y, gap = 8, x = 50 }: { y: number; gap?: number; x?: number }) => (
  <g>
    <circle cx={x - gap} cy={y} r={3.6} fill={INK} />
    <circle cx={x + gap} cy={y} r={3.6} fill={INK} />
    <circle cx={x - gap + 1.2} cy={y - 1.3} r={1.1} fill="#fff" />
    <circle cx={x + gap + 1.2} cy={y - 1.3} r={1.1} fill="#fff" />
  </g>
);

const ghost = (x: number, s: number, fill: string, shade: string) => (
  <g transform={`translate(${x} 0) scale(${s}) translate(-50 0)`}>
    <path d="M22 88 V46 A28 30 0 0 1 78 46 V88 L69 80 L60 88 L50 80 L40 88 L31 80Z" fill={fill} {...S} />
    <path d="M50 16 A28 30 0 0 1 78 46 V88 L69 80 L66 83 L66 48 Q66 26 50 16Z" fill={shade} />
    <path d="M22 88 V46 A28 30 0 0 1 78 46 V88 L69 80 L60 88 L50 80 L40 88 L31 80Z" fill="none" {...S} />
    <Eyes y={46} gap={9} />
    <ellipse cx={50} cy={60} rx={5} ry={6} fill={INK} />
  </g>
);

const ladder = (rail: string, railD: string, rung: string) => (
  <g>
    <path d="M30 92 L42 8 M70 92 L82 8" fill="none" {...S} stroke={INK} strokeWidth={11} />
    <path d="M30 92 L42 8" fill="none" stroke={rail} strokeWidth={6} strokeLinecap="round" />
    <path d="M70 92 L82 8" fill="none" stroke={railD} strokeWidth={6} strokeLinecap="round" />
    {[78, 58, 38, 18].map((y, i) => {
      const dx = (92 - y) * (12 / 84);
      return <path key={i} d={`M${30 + dx} ${y} H${70 + dx}`} fill="none" stroke={INK} strokeWidth={9} strokeLinecap="round" />;
    })}
    {[78, 58, 38, 18].map((y, i) => {
      const dx = (92 - y) * (12 / 84);
      return <path key={i} d={`M${30 + dx} ${y} H${70 + dx}`} fill="none" stroke={rung} strokeWidth={4} strokeLinecap="round" />;
    })}
  </g>
);

const bullseye = (cx: number, cy: number, r: number) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill={RED} {...S} />
    <path d={`M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r} A${r * 0.8} ${r} 0 0 0 ${cx} ${cy - r}Z`} fill={RED_D} />
    <circle cx={cx} cy={cy} r={r * 0.68} fill={SNOW} {...S} />
    <circle cx={cx} cy={cy} r={r * 0.36} fill={RED} {...S} />
    <circle cx={cx} cy={cy} r={r * 0.1} fill={INK} />
  </g>
);

const ART: Record<string, React.ReactNode> = {
  // Hit the Rate: a bullseye with an arrow in the middle.
  hitTheRate: (
    <g>
      {bullseye(46, 54, 38)}
      <path d="M48 52 L88 12" fill="none" {...S} strokeWidth={5} />
      <path d="M48 52 L88 12" fill="none" stroke={WOOD} strokeWidth={2} strokeLinecap="round" />
      <path d="M80 8 L92 4 L96 16 L88 20 L84 16Z" fill={GOLD} {...S} strokeWidth={2.4} />
    </g>
  ),
  // Rate Ladder: a ladder going up.
  rateLadder: ladder(GOLD, GOLD_D, GOLD),
  // Split Sniper: a stopwatch.
  splitSniper: (
    <g>
      <rect x={42} y={4} width={16} height={10} rx={3} fill={RED} {...S} />
      <path d="M74 20 L82 12" fill="none" {...S} strokeWidth={6} />
      <circle cx={50} cy={56} r={38} fill={SNOW} {...S} />
      <path d="M50 18 A38 38 0 0 1 50 94 A30 38 0 0 0 50 18Z" fill={SNOW_D} />
      <circle cx={50} cy={56} r={38} fill="none" {...S} strokeWidth={5} />
      {[0, 90, 180, 270].map((a) => <path key={a} d="M50 24 V31" transform={`rotate(${a} 50 56)`} fill="none" {...S} />)}
      <path d="M50 56 L50 30" fill="none" stroke={RED} strokeWidth={5} strokeLinecap="round" />
      <path d="M50 56 L68 64" fill="none" {...S} strokeWidth={5} />
      <circle cx={50} cy={56} r={5} fill={INK} />
    </g>
  ),
  // Freeze: a snowflake on ice.
  freeze: (
    <g>
      <circle cx={50} cy={50} r={44} fill={ICE} {...S} />
      <path d="M50 6 A44 44 0 0 1 50 94 A34 44 0 0 0 50 6Z" fill={ICE_D} />
      <circle cx={50} cy={50} r={44} fill="none" {...S} />
      <g>
        {[0, 60, 120].map((a) => (
          <g key={a} transform={`rotate(${a} 50 50)`}>
            <path d="M50 16 V84 M50 28 L42 20 M50 28 L58 20 M50 72 L42 80 M50 72 L58 80" fill="none" stroke={INK} strokeWidth={9} strokeLinecap="round" />
            <path d="M50 16 V84 M50 28 L42 20 M50 28 L58 20 M50 72 L42 80 M50 72 L58 80" fill="none" stroke={SNOW} strokeWidth={4.5} strokeLinecap="round" />
          </g>
        ))}
      </g>
    </g>
  ),
  // Ghost Rhythm: a friendly ghost.
  ghostRhythm: ghost(50, 1, SNOW, SNOW_D),
  // Chunk Club: a kettlebell.
  chunkClub: (
    <g>
      <path d="M30 44 C24 8 76 8 70 44" fill="none" {...S} strokeWidth={15} />
      <path d="M30 44 C24 8 76 8 70 44" fill="none" stroke="#3a4560" strokeWidth={9} strokeLinecap="round" />
      <path d="M50 34 C78 34 90 54 86 72 C83 86 72 92 50 92 C28 92 17 86 14 72 C10 54 22 34 50 34Z" fill="#3a4560" {...S} />
      <path d="M50 34 C78 34 90 54 86 72 C83 86 72 92 50 92 C66 84 72 56 50 34Z" fill="#262f45" />
      <path d="M50 34 C78 34 90 54 86 72 C83 86 72 92 50 92 C28 92 17 86 14 72 C10 54 22 34 50 34Z" fill="none" {...S} />
      <path d="M26 56 Q30 46 40 44" fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity={0.5} />
      <rect x={34} y={58} width={32} height={18} rx={4} fill={GOLD} {...S} strokeWidth={2.4} />
      <path d="M40 67 H60" fill="none" {...S} strokeWidth={3} />
    </g>
  ),
  // Pressure Ladder: a power dial with the needle in the red.
  pressureLadder: (
    <g>
      <path d="M8 74 A42 42 0 0 1 92 74Z" fill={SNOW} {...S} />
      <path d="M50 32 A42 42 0 0 1 92 74 H82 A32 32 0 0 0 50 42Z" fill={SNOW_D} />
      <path d="M16 74 A34 34 0 0 1 32 45" fill="none" stroke={GREEN} strokeWidth={9} />
      <path d="M32 45 A34 34 0 0 1 68 45" fill="none" stroke={GOLD} strokeWidth={9} />
      <path d="M68 45 A34 34 0 0 1 84 74" fill="none" stroke={RED} strokeWidth={9} />
      <path d="M8 74 A42 42 0 0 1 92 74Z" fill="none" {...S} />
      <path d="M50 74 L76 50" fill="none" {...S} strokeWidth={6} />
      <circle cx={50} cy={74} r={8} fill={INK} />
      <rect x={10} y={78} width={80} height={12} rx={6} fill="#3a4560" {...S} />
    </g>
  ),
  // Up Two: two green arrows up.
  upTwo: (
    <g>
      <path d="M14 56 L50 20 L86 56 L70 56 L50 36 L30 56Z" fill={GREEN} {...S} />
      <path d="M14 86 L50 50 L86 86 L70 86 L50 66 L30 86Z" fill={GREEN} {...S} />
      <path d="M50 20 L86 56 L70 56 L50 36Z M50 50 L86 86 L70 86 L50 66Z" fill={GREEN_D} />
      <path d="M14 56 L50 20 L86 56 L70 56 L50 36 L30 56Z M14 86 L50 50 L86 86 L70 86 L50 66 L30 86Z" fill="none" {...S} />
    </g>
  ),
  // Quiz Row: a speech bubble with a question mark.
  quizRow: (
    <g>
      <path d="M14 14 H86 A8 8 0 0 1 94 22 V66 A8 8 0 0 1 86 74 H44 L24 92 L28 74 H14 A8 8 0 0 1 6 66 V22 A8 8 0 0 1 14 14Z" fill={ICE_D} {...S} />
      <path d="M60 14 H86 A8 8 0 0 1 94 22 V66 A8 8 0 0 1 86 74 H70 Q84 44 60 14Z" fill="#3a95e0" />
      <path d="M14 14 H86 A8 8 0 0 1 94 22 V66 A8 8 0 0 1 86 74 H44 L24 92 L28 74 H14 A8 8 0 0 1 6 66 V22 A8 8 0 0 1 14 14Z" fill="none" {...S} />
      <path d="M38 34 Q38 22 50 22 Q62 22 62 32 Q62 40 50 44 V50" fill="none" stroke={INK} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M38 34 Q38 22 50 22 Q62 22 62 32 Q62 40 50 44 V50" fill="none" stroke={GOLD} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={50} cy={63} r={6} fill={GOLD} {...S} strokeWidth={2.6} />
    </g>
  ),
  // Blind Rate: a face with a blindfold.
  blindRate: (
    <g>
      <circle cx={50} cy={54} r={38} fill="#f4c9a0" {...S} />
      <path d="M50 16 A38 38 0 0 1 50 92 A30 38 0 0 0 50 16Z" fill="#e3ad80" />
      <circle cx={50} cy={54} r={38} fill="none" {...S} />
      <path d="M10 42 Q50 34 90 42 L90 58 Q50 50 10 58Z" fill={RED} {...S} />
      <path d="M88 46 L98 40 L96 54Z" fill={RED} {...S} strokeWidth={2.4} />
      <path d="M28 48 Q36 54 44 48 M56 48 Q64 54 72 48" fill="none" stroke={SNOW} strokeWidth={3} strokeLinecap="round" />
      <path d="M40 74 Q50 80 60 74" fill="none" {...S} strokeWidth={2.6} />
    </g>
  ),
  // Ratio Master: a swan gliding.
  ratioMaster: (
    <g>
      <path d="M8 84 Q50 92 92 84" fill="none" stroke={ICE_D} strokeWidth={5} strokeLinecap="round" />
      <path d="M18 64 Q24 84 54 82 Q84 80 88 58 Q72 66 60 62 Q48 58 42 46 Q36 30 46 22 Q54 16 60 24" fill={SNOW} {...S} />
      <path d="M88 58 Q84 80 54 82 Q74 72 76 62Z" fill={SNOW_D} />
      <path d="M18 64 Q34 56 50 70 Q36 74 18 64Z" fill={SNOW_D} {...S} strokeWidth={2.4} />
      <path d="M18 64 Q24 84 54 82 Q84 80 88 58 Q72 66 60 62 Q48 58 42 46 Q36 30 46 22 Q54 16 60 24" fill="none" {...S} />
      <path d="M58 22 L72 26 L60 30Z" fill="#ff8a1f" {...S} strokeWidth={2.4} />
      <circle cx={52} cy={24} r={2.8} fill={INK} />
    </g>
  ),
  // Sleigh Glide: an ice skate.
  sleighGlide: (
    <g>
      <path d="M26 12 H52 V44 Q80 46 84 64 V72 H22 Q20 40 26 12Z" fill={RED} {...S} />
      <path d="M52 44 Q80 46 84 64 V72 H62 Q72 56 52 44Z" fill={RED_D} />
      <path d="M26 12 H52 V44 Q80 46 84 64 V72 H22 Q20 40 26 12Z" fill="none" {...S} />
      <path d="M30 24 H48 M30 34 H48" fill="none" stroke={SNOW} strokeWidth={3} strokeLinecap="round" />
      <rect x={22} y={24} width={6} height={4} fill={SNOW} />
      <path d="M28 72 V82 M76 72 V82" fill="none" {...S} strokeWidth={4} />
      <path d="M12 84 H86 Q94 84 92 76" fill="none" {...S} strokeWidth={9} />
      <path d="M12 84 H86 Q94 84 92 76" fill="none" stroke={SNOW_D} strokeWidth={4} strokeLinecap="round" />
    </g>
  ),
  // Hold the Line: a candle with a steady flame.
  holdTheLine: (
    <g>
      <path d="M50 6 Q66 26 58 38 Q50 46 42 38 Q34 26 50 6Z" fill="#ff9d1f" {...S} />
      <path d="M50 18 Q58 30 54 36 Q50 40 46 36 Q42 30 50 18Z" fill={GOLD} />
      <path d="M50 42 V48" fill="none" {...S} />
      <rect x={34} y={48} width={32} height={40} rx={3} fill={SNOW} {...S} />
      <rect x={52} y={50} width={12} height={36} fill={SNOW_D} />
      <rect x={34} y={48} width={32} height={40} rx={3} fill="none" {...S} />
      <path d="M40 48 V58 Q40 62 44 60" fill="none" stroke={SNOW_D} strokeWidth={3} strokeLinecap="round" />
      <ellipse cx={50} cy={90} rx={30} ry={6} fill={GOLD} {...S} />
    </g>
  ),
  // Steady Sleigh: balance scales, level.
  steadySleigh: (
    <g>
      <path d="M50 14 V82" fill="none" {...S} strokeWidth={8} />
      <path d="M50 14 V82" fill="none" stroke={GOLD} strokeWidth={3} />
      <path d="M14 26 H86" fill="none" {...S} strokeWidth={8} />
      <path d="M14 26 H86" fill="none" stroke={GOLD} strokeWidth={3} strokeLinecap="round" />
      <path d="M14 26 L4 58 M14 26 L24 58 M86 26 L76 58 M86 26 L96 58" fill="none" stroke={INK} strokeWidth={2} />
      <path d="M2 58 H26 Q24 70 14 70 Q4 70 2 58Z" fill={GOLD} {...S} />
      <path d="M74 58 H98 Q96 70 86 70 Q76 70 74 58Z" fill={GOLD} {...S} />
      <path d="M30 92 Q30 80 50 80 Q70 80 70 92Z" fill={GOLD_D} {...S} />
      <circle cx={50} cy={14} r={6} fill={RED} {...S} strokeWidth={2.4} />
    </g>
  ),
  // Tug of War: a rope with a red flag in the middle.
  tugOfWar: (
    <g>
      <path d="M4 66 Q28 58 50 66 Q72 74 96 66" fill="none" {...S} strokeWidth={14} />
      <path d="M4 66 Q28 58 50 66 Q72 74 96 66" fill="none" stroke={WOOD} strokeWidth={8} strokeLinecap="round" />
      <path d="M10 60 L14 70 M22 58 L26 68 M34 59 L38 69 M62 69 L66 59 M74 72 L78 62 M86 71 L90 61" fill="none" stroke={WOOD_D} strokeWidth={2.4} strokeLinecap="round" />
      <path d="M50 66 V12" fill="none" {...S} strokeWidth={5} />
      <path d="M50 12 L82 22 L50 34Z" fill={RED} {...S} />
      <path d="M50 24 L82 22 L50 34Z" fill={RED_D} />
      <path d="M50 12 L82 22 L50 34Z" fill="none" {...S} />
      <circle cx={50} cy={66} r={7} fill={GOLD} {...S} strokeWidth={2.4} />
    </g>
  ),
  // King of the Hill: a gold crown on a snowy hill.
  kingOfTheHill: (
    <g>
      <path d="M2 94 Q50 52 98 94Z" fill={SNOW} {...S} />
      <path d="M50 62 Q76 70 98 94 H62 Q66 76 50 62Z" fill={SNOW_D} />
      <path d="M2 94 Q50 52 98 94Z" fill="none" {...S} />
      <path d="M22 58 L16 18 L36 36 L50 10 L64 36 L84 18 L78 58Z" fill={GOLD} {...S} />
      <path d="M50 10 L64 36 L84 18 L78 58 H56 Q66 34 50 10Z" fill={GOLD_D} />
      <path d="M22 58 L16 18 L36 36 L50 10 L64 36 L84 18 L78 58Z" fill="none" {...S} />
      <circle cx={50} cy={44} r={6} fill={RED} {...S} strokeWidth={2.4} />
      <circle cx={33} cy={48} r={4} fill={ICE_D} {...S} strokeWidth={2} />
      <circle cx={67} cy={48} r={4} fill={GREEN} {...S} strokeWidth={2} />
    </g>
  ),
  // Power Ten Pairs: a lightning bolt.
  powerTenPairs: (
    <g>
      <path d="M58 4 L18 56 H46 L36 96 L82 38 H54Z" fill={GOLD} {...S} />
      <path d="M54 38 H82 L36 96 L60 46Z" fill={GOLD_D} />
      <path d="M58 4 L18 56 H46 L36 96 L82 38 H54Z" fill="none" {...S} />
      <path d="M44 24 L32 42" fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
    </g>
  ),
  // Snowball Sleigh: a big snowball rolling with a snow trail.
  snowballSleigh: (
    <g>
      <path d="M4 90 Q30 80 44 86" fill="none" stroke={SNOW_D} strokeWidth={8} strokeLinecap="round" />
      <path d="M6 72 H22 M2 58 H16" fill="none" stroke={SNOW} strokeWidth={4} strokeLinecap="round" opacity={0.85} />
      <circle cx={60} cy={56} r={36} fill={SNOW} {...S} />
      <path d="M60 20 A36 36 0 0 1 60 92 A26 36 0 0 0 60 20Z" fill={SNOW_D} />
      <circle cx={60} cy={56} r={36} fill="none" {...S} />
      <path d="M38 40 Q46 32 56 34 M44 64 Q50 70 60 68 M66 38 Q72 46 70 54" fill="none" stroke={SNOW_D} strokeWidth={3} strokeLinecap="round" />
    </g>
  ),
  // Pause Drill: a big round pause button.
  pauseDrill: (
    <g>
      <circle cx={50} cy={50} r={44} fill={ICE_D} {...S} />
      <path d="M50 6 A44 44 0 0 1 50 94 A34 44 0 0 0 50 6Z" fill="#3a95e0" />
      <circle cx={50} cy={50} r={44} fill="none" {...S} />
      <rect x={30} y={28} width={14} height={44} rx={4} fill={SNOW} {...S} />
      <rect x={56} y={28} width={14} height={44} rx={4} fill={SNOW} {...S} />
    </g>
  ),
  // Micro Mayhem: a die mid-roll.
  microMayhem: (
    <g transform="rotate(-12 50 50)">
      <rect x={14} y={14} width={72} height={72} rx={14} fill={RED} {...S} />
      <path d="M86 28 V72 A14 14 0 0 1 72 86 H28 Q74 76 72 14 A14 14 0 0 1 86 28Z" fill={RED_D} />
      <rect x={14} y={14} width={72} height={72} rx={14} fill="none" {...S} />
      {[[32, 32], [68, 32], [50, 50], [32, 68], [68, 68]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={7} fill={SNOW} {...S} strokeWidth={2} />)}
    </g>
  ),
  // Ghost Crew: two ghosts side by side.
  ghostCrew: (
    <g>
      <g transform="translate(0 -6)">{ghost(34, 0.74, SNOW_D, '#aebbd8')}</g>
      <g transform="translate(0 26)">{ghost(64, 0.78, SNOW, SNOW_D)}</g>
    </g>
  ),
  // Pair Rate: two crossed oars.
  pairRate: (
    <g>
      {[-1, 1].map((d) => (
        <g key={d} transform={`rotate(${d * 40} 50 50)`}>
          <path d="M50 6 V68" fill="none" {...S} strokeWidth={9} />
          <path d="M50 6 V68" fill="none" stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
          <path d="M42 64 H58 L56 94 Q50 98 44 94Z" fill={d < 0 ? RED : ICE_D} {...S} />
          <rect x={46} y={4} width={8} height={14} rx={3} fill={INK} />
        </g>
      ))}
    </g>
  ),
  // Pair Ladder: a ladder with two coloured rails.
  pairLadder: ladder(RED, ICE_D, GOLD),
  // The sleigh break between objectives.
  // Reindeer Derby: a chequered finish flag over a snowy track.
  reindeerDerby: (
    <g>
      <path d="M4 92 Q50 78 96 92Z" fill={SNOW} {...S} />
      <path d="M26 92 V10" fill="none" {...S} strokeWidth={5} />
      <path d="M26 12 H86 V52 H26Z" fill={SNOW} {...S} />
      <path d="M26 12 H41 V25 H26Z M56 12 H71 V25 H56Z M41 25 H56 V38 H41Z M71 25 H86 V38 H71Z M26 38 H41 V52 H26Z M56 38 H71 V52 H56Z" fill={INK} />
      <path d="M26 12 H86 V52 H26Z" fill="none" {...S} />
      <circle cx={26} cy={9} r={5} fill={GOLD} {...S} strokeWidth={2.4} />
    </g>
  ),
  // Snowball Throw: a target with a snowball stuck near the middle.
  snowballThrow: (
    <g>
      <circle cx={50} cy={50} r={44} fill={SNOW} {...S} />
      <circle cx={50} cy={50} r={29} fill={RED} {...S} />
      <circle cx={50} cy={50} r={13} fill={GOLD} {...S} />
      <circle cx={62} cy={40} r={11} fill={SNOW} {...S} strokeWidth={2.6} />
      <path d="M58 33 Q64 31 68 36" fill="none" stroke={SNOW_D} strokeWidth={3} strokeLinecap="round" />
    </g>
  ),
  // Elf Cookie Dash: a chocolate-chip cookie with a bite out of it.
  cookieDash: (
    <g>
      <path d="M50 8 A42 42 0 1 0 92 52 Q80 54 78 42 Q66 42 66 30 Q54 26 58 12 Q54 8 50 8Z" fill={WOOD} {...S} />
      <path d="M50 92 A42 42 0 0 0 92 52 Q86 56 80 50 Q76 80 50 92Z" fill={WOOD_D} />
      <path d="M50 8 A42 42 0 1 0 92 52 Q80 54 78 42 Q66 42 66 30 Q54 26 58 12 Q54 8 50 8Z" fill="none" {...S} />
      {[[30, 34], [44, 56], [26, 62], [62, 66], [46, 28]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={5.5} fill="#4a2a12" />)}
    </g>
  ),
  sleigh: (
    <g>
      <path d="M14 30 Q10 64 22 70 H78 Q90 70 92 50 L82 50 Q80 60 72 60 H40 Q34 60 30 30Z" fill={RED} {...S} />
      <path d="M30 30 Q34 60 40 60 H58 Q46 54 44 30Z" fill={RED_D} />
      <path d="M14 30 Q10 64 22 70 H78 Q90 70 92 50 L82 50 Q80 60 72 60 H40 Q34 60 30 30Z" fill="none" {...S} />
      <path d="M8 26 H36" fill="none" {...S} strokeWidth={7} />
      <path d="M8 26 H36" fill="none" stroke={GOLD} strokeWidth={3} strokeLinecap="round" />
      <path d="M30 70 V80 M70 70 V80" fill="none" {...S} strokeWidth={4} />
      <path d="M6 80 H84 Q96 80 94 68" fill="none" {...S} strokeWidth={9} />
      <path d="M6 80 H84 Q96 80 94 68" fill="none" stroke={GOLD} strokeWidth={4} strokeLinecap="round" />
      <rect x={50} y={34} width={22} height={22} rx={3} fill={GREEN} {...S} />
      <path d="M61 34 V56 M50 45 H72" fill="none" stroke={GOLD} strokeWidth={3.4} />
    </g>
  ),
};

/** True when an objective has a drawn picture (otherwise its emoji is shown). */
export const hasObjectiveArt = (id: string) => id in ART;

/** The objective's picture, or its emoji when there is no drawing for it. */
export function ObjectiveIcon({ id, fallback, className }: { id: string; fallback?: string; className?: string }) {
  if (!(id in ART)) return <span className={className}>{fallback}</span>;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={`avatar-svg obj-svg ${className ?? ''}`} viewBox="0 0 100 100" aria-hidden>
      {ART[id]}
    </svg>
  );
}

export const OBJECTIVE_ART_IDS = Object.keys(ART);
