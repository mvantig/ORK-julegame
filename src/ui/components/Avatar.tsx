// The eight player characters, drawn for this game in one style (flat shapes, one light from the
// top left, a soft shadow side, a dark outline) so they look the same on every computer. Emoji
// looked different on Windows, Mac and Chrome. Size follows the font size, like the emoji did.
import type React from 'react';

const INK = '#0b1633';
const S = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

/** Eyes + a little smile, shared by most characters. */
function Face({ x = 50, y = 50, gap = 9, smile = true }: { x?: number; y?: number; gap?: number; smile?: boolean }) {
  return (
    <g>
      <g className="eyes">
      <circle cx={x - gap} cy={y} r={3.6} fill={INK} />
      <circle cx={x + gap} cy={y} r={3.6} fill={INK} />
      <circle cx={x - gap + 1.2} cy={y - 1.3} r={1.1} fill="#fff" />
      <circle cx={x + gap + 1.2} cy={y - 1.3} r={1.1} fill="#fff" />
      </g>
      {smile && <path d={`M${x - 6} ${y + 8} Q${x} ${y + 13} ${x + 6} ${y + 8}`} fill="none" {...S} strokeWidth={2.6} />}
    </g>
  );
}

const Cheeks = ({ y = 58, gap = 15 }: { y?: number; gap?: number }) => (
  <g fill="#ff7a8a" opacity={0.55}>
    <ellipse cx={50 - gap} cy={y} rx={5} ry={3.2} />
    <ellipse cx={50 + gap} cy={y} rx={5} ry={3.2} />
  </g>
);

const ART: Record<string, React.ReactNode> = {
  reindeer: (
    <g>
      {/* antlers */}
      <path d="M33 30 C26 20 22 14 16 10 M26 21 L16 22 M67 30 C74 20 78 14 84 10 M74 21 L84 22" fill="none" {...S} stroke="#8a5a2b" strokeWidth={6} />
      <path d="M33 30 C26 20 22 14 16 10 M26 21 L16 22 M67 30 C74 20 78 14 84 10 M74 21 L84 22" fill="none" stroke={INK} strokeWidth={1.5} opacity={0.35} />
      {/* ears */}
      <ellipse cx={22} cy={42} rx={11} ry={6} fill="#b97a43" {...S} transform="rotate(-25 22 42)" />
      <ellipse cx={78} cy={42} rx={11} ry={6} fill="#b97a43" {...S} transform="rotate(25 78 42)" />
      {/* head */}
      <ellipse cx={50} cy={56} rx={27} ry={30} fill="#c98a4f" {...S} />
      <path d="M50 26 A27 30 0 0 1 77 56 A27 30 0 0 1 64 82 Q74 58 50 26Z" fill="#a8703c" />
      <ellipse cx={50} cy={72} rx={17} ry={12} fill="#f1d3ad" {...S} />
      <Face y={50} gap={10} smile={false} />
      <path d="M44 78 Q50 82 56 78" fill="none" {...S} strokeWidth={2.4} />
      {/* red nose */}
      <circle cx={50} cy={67} r={7.5} fill="#e5262f" {...S} />
      <circle cx={47.5} cy={64.5} r={2.2} fill="#fff" opacity={0.8} />
    </g>
  ),
  snowman: (
    <g>
      <circle cx={50} cy={78} r={20} fill="#f7f9ff" {...S} />
      <circle cx={50} cy={46} r={22} fill="#f7f9ff" {...S} />
      <path d="M50 24 A22 22 0 0 1 72 46 A22 22 0 0 1 58 66 Q70 46 50 24Z" fill="#cfd8ee" />
      {/* hat */}
      <rect x={30} y={24} width={40} height={6} rx={3} fill="#1d2433" {...S} />
      <rect x={37} y={5} width={26} height={21} rx={3} fill="#1d2433" {...S} />
      <rect x={37} y={18} width={26} height={5} fill="#e5262f" />
      <Face y={43} gap={8} smile={false} />
      {/* carrot nose */}
      <path d="M50 49 L66 53 L50 55 Z" fill="#ff8a1f" {...S} strokeWidth={2} />
      <path d="M43 59 Q50 63 57 59" fill="none" {...S} strokeWidth={2.4} />
      {/* scarf */}
      <path d="M30 64 Q50 72 70 64 L70 70 Q50 78 30 70Z" fill="#e5262f" {...S} />
      <path d="M60 70 L64 88 L56 88 L54 72" fill="#e5262f" {...S} />
      <circle cx={50} cy={82} r={2.6} fill={INK} />
      <circle cx={50} cy={91} r={2.6} fill={INK} />
    </g>
  ),
  elf: (
    <g>
      {/* ears */}
      <path d="M26 54 L8 40 L28 66Z" fill="#f4c9a0" {...S} />
      <path d="M74 54 L92 40 L72 66Z" fill="#f4c9a0" {...S} />
      <circle cx={50} cy={60} r={26} fill="#f4c9a0" {...S} />
      <path d="M50 34 A26 26 0 0 1 76 60 A26 26 0 0 1 62 83 Q72 60 50 34Z" fill="#e3ad80" />
      {/* hat */}
      <path d="M22 46 Q36 4 86 8 Q64 18 78 46Z" fill="#22a35a" {...S} />
      <rect x={20} y={40} width={60} height={11} rx={5.5} fill="#e5262f" {...S} />
      <circle cx={87} cy={9} r={6} fill="#f3d43d" {...S} />
      <Cheeks y={68} gap={14} />
      <Face y={60} gap={9} />
    </g>
  ),
  gingerbread: (
    <g>
      <path d="M50 8 a17 17 0 0 1 12 29 h18 a8 8 0 0 1 0 16 h-14 l12 30 a8 8 0 0 1 -15 6 l-13 -22 l-13 22 a8 8 0 0 1 -15 -6 l12 -30 h-14 a8 8 0 0 1 0 -16 h18 a17 17 0 0 1 12 -29z" fill="#c47a3c" {...S} />
      <path d="M62 37 h18 a8 8 0 0 1 0 16 h-14 l12 30 a8 8 0 0 1 -6 9 l-12 -40z" fill="#a5612b" />
      {/* icing */}
      <path d="M22 41 q3 4 6 0 q3 4 6 0 M66 41 q3 4 6 0 q3 4 6 0 M33 85 q3 -4 6 0 M61 85 q3 -4 6 0" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" />
      <Face y={22} gap={6.5} smile={false} />
      <path d="M44 29 Q50 34 56 29" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={50} cy={47} r={3.4} fill="#e5262f" {...S} strokeWidth={1.6} />
      <circle cx={50} cy={58} r={3.4} fill="#22a35a" {...S} strokeWidth={1.6} />
    </g>
  ),
  penguin: (
    <g>
      <ellipse cx={30} cy={90} rx={10} ry={5} fill="#ff9d1f" {...S} />
      <ellipse cx={70} cy={90} rx={10} ry={5} fill="#ff9d1f" {...S} />
      <ellipse cx={50} cy={56} rx={30} ry={35} fill="#1d2433" {...S} />
      <ellipse cx={50} cy={64} rx={20} ry={25} fill="#f7f9ff" />
      <ellipse cx={50} cy={46} rx={18} ry={15} fill="#f7f9ff" />
      <Face y={44} gap={8} smile={false} />
      <path d="M43 52 L57 52 L50 60Z" fill="#ff9d1f" {...S} strokeWidth={2} />
      <Cheeks y={53} gap={14} />
      {/* bobble hat */}
      <path d="M26 32 Q50 0 74 32Z" fill="#e5262f" {...S} />
      <rect x={24} y={28} width={52} height={8} rx={4} fill="#f7f9ff" {...S} />
      <circle cx={50} cy={10} r={6} fill="#f7f9ff" {...S} />
    </g>
  ),
  santa: (
    <g>
      {/* beard */}
      <path d="M22 54 Q20 92 50 94 Q80 92 78 54Z" fill="#f7f9ff" {...S} />
      <circle cx={50} cy={54} r={22} fill="#f4c9a0" {...S} />
      <Cheeks y={60} gap={13} />
      <Face y={52} gap={8} smile={false} />
      {/* moustache */}
      <path d="M50 64 Q40 58 32 66 Q42 70 50 66 Q58 70 68 66 Q60 58 50 64Z" fill="#f7f9ff" {...S} strokeWidth={2} />
      <circle cx={50} cy={60} r={4} fill="#ff8a8a" {...S} strokeWidth={1.8} />
      {/* hat */}
      <path d="M26 38 Q34 4 66 10 Q86 16 86 40 L74 36Z" fill="#e5262f" {...S} />
      <rect x={22} y={32} width={56} height={11} rx={5.5} fill="#f7f9ff" {...S} />
      <circle cx={86} cy={42} r={7} fill="#f7f9ff" {...S} />
    </g>
  ),
  star: (
    <g>
      <path d="M50 6 L62 36 L94 38 L69 58 L77 90 L50 72 L23 90 L31 58 L6 38 L38 36Z" fill="#f3d43d" {...S} />
      <path d="M50 6 L62 36 L94 38 L69 58 L77 90 L50 72Z" fill="#e0b52a" />
      <path d="M50 6 L62 36 L94 38 L69 58 L77 90 L50 72 L23 90 L31 58 L6 38 L38 36Z" fill="none" {...S} />
      <Cheeks y={58} gap={12} />
      <Face y={50} gap={8} />
    </g>
  ),
  tree: (
    <g>
      <rect x={43} y={80} width={14} height={14} rx={2} fill="#8a5a2b" {...S} />
      <path d="M50 14 L82 84 L18 84Z" fill="#1f8f4e" {...S} />
      <path d="M50 14 L82 84 L56 84Z" fill="#176f3c" />
      <path d="M50 14 L82 84 L18 84Z" fill="none" {...S} />
      <path d="M30 58 Q50 66 72 54 M24 74 Q50 82 78 70" fill="none" stroke="#f3d43d" strokeWidth={3} strokeLinecap="round" />
      <circle cx={40} cy={50} r={4.5} fill="#e5262f" {...S} strokeWidth={2} />
      <circle cx={62} cy={66} r={4.5} fill="#4fb4ff" {...S} strokeWidth={2} />
      <circle cx={36} cy={72} r={4.5} fill="#e584d6" {...S} strokeWidth={2} />
      <path d="M50 2 L54 11 L63 11 L56 17 L59 26 L50 20 L41 26 L44 17 L37 11 L46 11Z" fill="#f3d43d" {...S} strokeWidth={2} />
    </g>
  ),
};

export function Avatar({ id, className }: { id: string; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={`avatar-svg ${className ?? ''}`} viewBox="0 0 100 100" aria-hidden>
      {ART[id] ?? ART.star}
    </svg>
  );
}
