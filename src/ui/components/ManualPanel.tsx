// On-screen controls for a "manual" slot, so the game can be tested without rowing.
import { useState } from 'react';
import type { SimulatedErgAdapter } from '../../erg/simulated';
import { t } from '../../i18n';

export function ManualPanel({ sim, onChange }: { sim: SimulatedErgAdapter; onChange: () => void }) {
  const [open, setOpen] = useState(true);
  const m = sim.manual;
  const set = (patch: Partial<typeof m>) => {
    Object.assign(m, patch);
    onChange();
  };
  return (
    <div className={`manual-panel ${open ? '' : 'closed'}`}>
      <div className="manual-title" onClick={() => setOpen(!open)}>
        {t.manual.heading} {sim.slot}) · {m.rate} spm {open ? '▾' : '▸'}
      </div>
      {open && <>
      <label>
        {t.manual.rate}
        <input type="range" min={16} max={36} step={1} value={m.rate} onChange={(e) => set({ rate: Number(e.target.value) })} />
        <span className="val">{m.rate} spm</span>
      </label>
      <label>
        {t.manual.power}
        <input type="range" min={40} max={400} step={10} value={m.powerW} onChange={(e) => set({ powerW: Number(e.target.value) })} />
        <span className="val">{m.powerW} W</span>
      </label>
      <label>
        <input type="checkbox" checked={m.rowing} onChange={(e) => set({ rowing: e.target.checked })} /> {t.manual.rowing}
        <button
          className={`btn ${m.easy ? 'active' : ''}`}
          onMouseDown={() => set({ easy: true })}
          onMouseUp={() => set({ easy: false })}
          onMouseLeave={() => m.easy && set({ easy: false })}
        >
          {t.manual.easy}
        </button>
      </label>
      <div className="keys">{t.manual.keys}</div>
      </>}
    </div>
  );
}
