// The big drawn playfield for the quick games, between the call and the lanes:
//  - Reindeer Derby: a snowy track with one lane per rower (their own character on a sleigh) and Rudolph.
//  - Snowball Throw: one big target; each rower's latest snowballs land on it in their colour.
//  - Elf Cookie Dash: a night sky in three heights; every rower is an elf, cookies and coal float in.
// One picture everyone can read from across the room; the lanes below keep one number + one bar each.
import type { RoundVisual } from '../../game/types';
import { colourVar } from '../theme';
import { Avatar } from './Avatar';

type Quick = Extract<RoundVisual, { kind: 'derby' | 'throw' | 'cookies' }>;

export const isQuickVisual = (v: RoundVisual | undefined): v is Quick =>
  !!v && (v.kind === 'derby' || v.kind === 'throw' || v.kind === 'cookies');

export function QuickField({ visual, avatars }: { visual: Quick; avatars: Record<number, string> }) {
  if (visual.kind === 'derby') return <Derby v={visual} avatars={avatars} />;
  if (visual.kind === 'throw') return <Throw v={visual} />;
  return <Cookies v={visual} avatars={avatars} />;
}

/** A red sleigh with the rower's character sitting in it. */
function Sleigh({ avatar }: { avatar: string }) {
  return (
    <span className="qf-sleigh">
      <span className="spray" />
      <span className="qf-rider"><Avatar id={avatar} /></span>
      <svg viewBox="0 0 100 50" className="qf-sleigh-body" aria-hidden>
        <path d="M8 6 Q4 34 16 38 H76 Q88 38 92 22 L80 22 Q78 30 70 30 H30 Q24 30 22 6Z" fill="#e5262f" stroke="#0b1633" strokeWidth={3} strokeLinejoin="round" />
        <path d="M4 46 H82 Q96 46 96 34" fill="none" stroke="#0b1633" strokeWidth={7} strokeLinecap="round" />
        <path d="M4 46 H82 Q96 46 96 34" fill="none" stroke="#f3d43d" strokeWidth={3} strokeLinecap="round" />
      </svg>
    </span>
  );
}

function Derby({ v, avatars }: { v: Extract<Quick, { kind: 'derby' }>; avatars: Record<number, string> }) {
  const rows = v.sleighs.length;
  const left = (pos: number) => `${8 + pos * 84}%`;
  return (
    <div className={`qfield qf-derby ${v.sprint ? 'sprint' : ''} ${rows > 4 ? 'many' : ''}`} style={{ ['--rows' as string]: rows }}>
      {[25,50,75].map(p => <span key={p} className="race-mark" style={{left:left(p/100)}}>{p}%</span>)}
      <div className="qf-flag" />
      {/* Rudolph's pace sleigh as a line across every lane: be right of it to beat him. */}
      <div className="qf-rudolph" style={{ left: left(v.rudolph) }}><span><Avatar id="reindeer" /></span></div>
      {v.sleighs.map((s) => (
        <div key={s.slot} className="qf-row" style={colourVar(s.slot)}>
          <span className="qf-num">{s.slot}</span>
          <span className={`qf-runner ${s.finished ? 'done' : ''}`} style={{ left: left(s.pos) }}>
            <Sleigh avatar={avatars[s.slot] ?? 'star'} />
            {rows > 1 && s.place <= 3 && <span className={`qf-place p${s.place}`}>{s.place}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

function Throw({ v }: { v: Extract<Quick, { kind: 'throw' }> }) {
  // Rings as in the scoring (snowballThrow.ts): the miss line is at 1/1.15 of the board, the 25 ring
  // at 2/3.5 of that, the bullseye at 1/3.5 of it.
  const outer = 100 / 1.15;
  return (
    <div className="qfield qf-throw">
      <span className="qf-hint top">▲ too hard</span>
      <svg viewBox="-110 -110 220 220" className="qf-target" aria-hidden>
        <circle r={108} fill="#2f6f4f" />
        <circle r={outer} fill="#f7f9ff" stroke="#0b1633" strokeWidth={3} />
        <circle r={(outer * 2) / 3.5} fill="#e5262f" stroke="#0b1633" strokeWidth={3} />
        <circle r={outer / 3.5} fill="#f3d43d" stroke="#0b1633" strokeWidth={3} />
        <text y={outer - 10} textAnchor="middle" className="qf-ring-label">10</text>
        <text y={(outer * 2) / 3.5 - 8} textAnchor="middle" className="qf-ring-label light">25</text>
        {v.throws.map((b) => (
          <g key={b.id} className="qf-ball" style={{ ...colourVar(b.slot), transform: `translate(${b.x * 100}px, ${-b.y * 100}px)` }}>
            <g className="flight">
            {b.ring === 0 && <circle className="impact" r={20} stroke="#ffce51" strokeWidth={4} fill="none" />}
            <circle r={13} fill="var(--c)" stroke="#fff" strokeWidth={3.5} />
            <text y={5.5} textAnchor="middle" className="qf-ball-num">{b.slot}</text></g>
          </g>
        ))}
      </svg>
      <span className="qf-hint bottom">▼ too soft</span>
    </div>
  );
}

function Cookies({ v, avatars }: { avatars: Record<number, string>; v: Extract<Quick, { kind: 'cookies' }> }) {
  const n = v.elves.length;
  const bandTop = (h: number) => `${(2 - h) * 33.33 + 16.67}%`;
  // The elves stand side by side on the left (wider apart with more rowers); cookies reach them at `edge`.
  const spread = n > 1 ? (n - 1) * (n > 4 ? 5.65 : 7.5) : 0;
  const edge = 10 + spread;
  return (
    <div className="qfield qf-cookies">
      {['HIGH', 'MID', 'LOW'].map((l, i) => <div key={l} className={`qf-band b${i}`}><span>{l}</span></div>)}
      <div className="catch-line" style={{left: edge + "%"}} />
      {v.items.map((it) => (
        <span key={it.id} className={`qf-item ${it.coal ? 'coal' : 'cookie'} ${it.x < 0 ? 'gone' : ''}`} style={{ left: `${edge + it.x * (92 - edge)}%`, top: bandTop(it.h) }}>
          {it.coal ? <Coal /> : <Cookie />}
        </span>
      ))}
      {v.elves.map((e, i) => (
        <span
          key={e.slot}
          className={`qf-elf ${e.munch ?? ''} ${n > 4 ? 'small' : ''}`}
          style={{ ...colourVar(e.slot), left: `${5 + (n > 1 ? (i / (n - 1)) * spread : 1)}%`, top: bandTop(e.h), zIndex: 10 + i }}
        >
          <Avatar id={avatars[e.slot] ?? "elf"} />
          <span className="qf-elf-num">{e.slot}</span>
          {/* Each elf carries its cookie count, so it stays visible with 5-8 ergs (small lanes hide badges). */}
          <span className="qf-elf-count">🍪{e.cookies}</span>
          {e.munch && <span className="qf-munch">{e.munch === 'cookie' ? '+1' : '−1'}</span>}
        </span>
      ))}
    </div>
  );
}

const Cookie = () => (
  <svg viewBox="0 0 100 100" aria-hidden>
    <circle cx={50} cy={50} r={42} fill="#d08a45" stroke="#0b1633" strokeWidth={5} />
    <path d="M50 8 A42 42 0 0 1 92 50 A42 42 0 0 1 50 92 Q78 70 70 40 Q64 18 50 8Z" fill="#b06e30" />
    {[[34, 34], [62, 30], [44, 60], [68, 62], [28, 58]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={6} fill="#4a2a12" />)}
  </svg>
);

const Coal = () => (
  <svg viewBox="0 0 100 100" aria-hidden>
    <path d="M14 58 L26 24 L56 12 L84 30 L90 62 L66 88 L30 86Z" fill="#2b2f3a" stroke="#0b1633" strokeWidth={5} strokeLinejoin="round" />
    <path d="M56 12 L84 30 L90 62 L66 88 L60 50Z" fill="#1a1d25" />
    <path d="M30 34 L46 26" stroke="#6b7385" strokeWidth={5} strokeLinecap="round" />
  </svg>
);
