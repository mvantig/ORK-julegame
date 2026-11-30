// A short, fun animation as the next objective's card comes in (about 2.5 s, slow enough to read, inside the intro time,
// so it never takes rowing time). They take turns: Santa's sleigh flies past, a snow burst,
// a present bursts open, a candy-cane wipe; the last objective gets a gold "FINAL OBJECTIVE!" wipe.
// Pure CSS animations (styles.css, "Transitions"); turned off when the computer asks for less motion.
// Each one has its own sound (audio/sfx.ts), timed to these animations. A Bluetooth speaker plays
// sound late, so the moving parts start that much later (the "speaker delay" setting) to stay in step.
import { useEffect, useState } from 'react';
import type { TransitionKind } from '../../game/hype';
import { t } from '../../i18n';

/** Snowflakes for the snow burst: direction (x, y in vw/vh) and spin for each. */
const FLAKES = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  return { dx: Math.cos(a) * 60, dy: Math.sin(a) * 55, spin: (i % 2 ? 1 : -1) * (180 + i * 20), delay: (i % 3) * 60 };
});
const CONFETTI = ['⭐', '🎉', '✨', '🎄', '⭐', '✨', '🎉', '❄️'];

export function TransitionOverlay({ kind, delayMs = 0 }: { kind: TransitionKind; delayMs?: number }) {
  const banner = kind === 'final' ? t.transition.final : t.transition.next;
  const [go, setGo] = useState(delayMs <= 0);
  useEffect(() => {
    if (go) return;
    const id = window.setTimeout(() => setGo(true), delayMs);
    return () => window.clearTimeout(id);
  }, [go, delayMs]);
  return (
    <div className={`transition tr-${kind}`} aria-hidden>
      {go && <TransitionParts kind={kind} banner={banner} />}
    </div>
  );
}

function TransitionParts({ kind, banner }: { kind: TransitionKind; banner: string }) {
  return (
    <>
      {kind === 'sleigh' && (
        <div className="tr-sleigh-team">
          <span className="tr-banner">{banner}</span>
          {/* Sleigh behind, reindeer in front, all facing the way they fly (right). */}
          <span className="tr-sleigh-emoji tr-face-right">🛷</span>
          <span className="tr-sleigh-emoji tr-face-right">🦌</span>
          <span className="tr-sleigh-emoji tr-face-right">🦌</span>
          <span className="tr-trail">✨ ✨ ✨</span>
        </div>
      )}
      {kind === 'snow' && (
        <>
          {FLAKES.map((f, i) => (
            <span key={i} className="tr-flake" style={{
              ['--dx' as string]: `${f.dx}vw`, ['--dy' as string]: `${f.dy}vh`, ['--spin' as string]: `${f.spin}deg`,
              animationDelay: `${f.delay}ms`,
            }}>❄️</span>
          ))}
          <span className="tr-banner tr-center">{banner}</span>
        </>
      )}
      {kind === 'gift' && (
        <>
          <span className="tr-gift">🎁</span>
          {CONFETTI.map((c, i) => {
            const a = (i / CONFETTI.length) * Math.PI * 2;
            return (
              <span key={i} className="tr-confetti" style={{ ['--dx' as string]: `${Math.cos(a) * 40}vw`, ['--dy' as string]: `${Math.sin(a) * 38}vh` }}>{c}</span>
            );
          })}
          <span className="tr-banner tr-center tr-late">{banner}</span>
        </>
      )}
      {(kind === 'stripes' || kind === 'final') && (
        <>
          <div className="tr-wipe" />
          <span className="tr-banner tr-center">{banner}</span>
        </>
      )}
    </>
  );
}
