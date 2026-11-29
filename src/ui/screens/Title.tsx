import { useState } from 'react';
import { t } from '../../i18n';
import { Star } from '../components/Star';

export function Title({ onStart }: { onStart: () => void }) {
  // The club logo is optional: put it in public/ork-logo.jpg. If it is missing we just show the star.
  const [logoOk, setLogoOk] = useState(true);
  return (
    <div className="screen">
      <Star className="title-star" />
      {logoOk && <img className="title-logo" src="ork-logo.jpg" alt={t.club} onError={() => setLogoOk(false)} />}
      <h1 className="title-name">{t.appName}</h1>
      <p className="title-tag">{t.title.tagline}</p>
      <button className="press" onClick={onStart}>{t.title.pressSpace}</button>
    </div>
  );
}
