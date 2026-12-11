import { useEffect, useState } from 'react';
import { AVATARS } from '../../game/machine';
import { t } from '../../i18n';
import { Avatar } from '../components/Avatar';
import { Star } from '../components/Star';

/** After this long on the title screen with nobody touching anything, a "how to play" loop starts. */
const IDLE_MS = 15000;
/** Each how-to-play card shows this long. */
const CARD_MS = 5000;

export function Title({ onStart }: { onStart: () => void }) {
  // The club logo is optional: put it in public/ork-logo.jpg. If it is missing we just show the star.
  const [logoOk, setLogoOk] = useState(true);
  // Attract mode: like an arcade machine, the title shows people walking past the ergs how to play.
  const [card, setCard] = useState(-1);
  useEffect(() => {
    let idle = 0;
    let loop = 0;
    const wake = () => {
      setCard(-1);
      window.clearTimeout(idle);
      window.clearInterval(loop);
      idle = window.setTimeout(() => {
        setCard(0);
        loop = window.setInterval(() => setCard((c) => (c + 1) % 3), CARD_MS);
      }, IDLE_MS);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(idle);
      window.clearInterval(loop);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
    };
  }, []);

  if (card >= 0) {
    return (
      <div className="screen attract" onClick={() => setCard(-1)}>
        <div className="attract-step">{t.title.howTo} · {card + 1}/3</div>
        <div className="attract-card" key={card}>
          {card === 0 && (
            <>
              <div className="attract-row">
                {AVATARS.slice(0, 4).map((a, i) => (
                  <span key={a} className="attract-hop" style={{ animationDelay: `${i * 0.25}s` }}><Avatar id={a} /></span>
                ))}
              </div>
              <h1 className="attract-title">{t.title.how1}</h1>
              <p className="attract-text">{t.title.how1b}</p>
            </>
          )}
          {card === 1 && (
            <>
              <div className="attract-call">RATE 22!</div>
              <div className="attract-lane">
                <div className="attract-num"><span className="attract-count" /> <small>{t.round.rate}</small></div>
                <div className="attract-hint">✓ HOLD IT!</div>
                <div className="tuner-bar attract-bar">
                  <div className="tuner-amber" style={{ left: '30%', width: '40%' }} />
                  <div className="tuner-green" style={{ left: '42%', width: '16%' }} />
                  <div className="tuner-needle attract-needle" />
                </div>
              </div>
              <h1 className="attract-title">{t.title.how2}</h1>
              <p className="attract-text">{t.title.how2b}</p>
            </>
          )}
          {card === 2 && (
            <>
              <div className="attract-podium">
                <span className="attract-pts">+40</span>
                <div className="attract-blocks">
                  <div style={{ height: '14vh', background: 'var(--s3)' }}><Avatar id="elf" /></div>
                  <div style={{ height: '22vh', background: 'var(--gold)' }}><Avatar id="reindeer" /></div>
                  <div style={{ height: '10vh', background: 'var(--s4)' }}><Avatar id="gingerbread" /></div>
                </div>
              </div>
              <h1 className="attract-title">{t.title.how3}</h1>
              <p className="attract-text">{t.title.how3b}</p>
            </>
          )}
        </div>
        <button className="press" onClick={onStart}>{t.title.pressSpace}</button>
      </div>
    );
  }

  return (
    <div className="screen">
      <span className="club-sign">OSLO ROKLUBB</span>
      <Star className="title-star" />
      {logoOk && <img className="title-logo" src="ork-logo.jpg" alt={t.club} onError={() => setLogoOk(false)} />}
      <h1 className="title-name">{t.appName}</h1>
      <p className="title-edition">{t.edition}</p>
      <p className="title-tag">{t.title.tagline}</p>
      <div className="title-cast">
        {AVATARS.map((a, i) => <span key={a} className="attract-hop" style={{ animationDelay: `${i * 0.18}s` }}><Avatar id={a} /></span>)}
      </div>
      <button className="press" onClick={onStart}>{t.title.pressSpace}</button>
      {/* Required by the CC BY 4.0 licence of the crowd cheers (src/assets/sfx/CREDITS.md). */}
      <p className="title-credits">
        {t.title.creditsCheers}{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
      </p>
    </div>
  );
}
