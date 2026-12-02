// "Build my own": a full-screen builder for your own session. Tap an event on the left to add it,
// set the order and each event's length on the right, then save it under a name. Saved sessions
// show up as their own big cards under "What kind of night?".

import { useState } from 'react';
import { config } from '../../config';
import type { GameMachine, Settings as S } from '../../game/machine';
import { createRound, objective, OBJECTIVES, type ObjectiveEntry } from '../../game/rounds';
import { itemKey, parseItem, planSeconds, warmupS } from '../../game/session';
import type { ObjectiveLength } from '../../game/types';
import { t } from '../../i18n';
import { ObjectiveIcon } from '../components/ObjectiveIcon';

interface Props {
  game: GameMachine;
  onChange: () => void;
  onClose: () => void;
}

const LENGTHS: ObjectiveLength[] = ['short', 'normal', 'long'];

/** The event groups on the left, in this order. */
const GROUPS: { key: string; has: (e: ObjectiveEntry) => boolean }[] = [
  { key: 'quick', has: (e) => e.pack === 'quick' || e.id === 'microMayhem' },
  { key: 'solo', has: (e) => e.mode === 'solo' && e.pack !== 'quick' && e.id !== 'microMayhem' },
  { key: 'pairs', has: (e) => e.mode === 'pairs' },
  { key: 'team', has: (e) => e.mode === 'team' },
  { key: 'versus', has: (e) => e.mode === 'versus' && e.pack !== 'quick' },
];

const nameOf = (id: string) => {
  const e = objective(id);
  return e ? e.name ?? e.make({}).name : id;
};
const iconOf = (id: string, cls: string) => {
  const e = objective(id);
  return <ObjectiveIcon id={id} fallback={e?.icon ?? e?.make({}).icon} className={cls} />;
};
/** Only offer Short / Normal / Long when they really differ for this event. */
const hasLengths = (id: string) => new Set(LENGTHS.map((l) => createRound(id, l).durationS)).size > 1;

export function SessionBuilder({ game, onChange, onClose }: Props) {
  const s = game.settings;
  const tb = t.builder;
  const [name, setName] = useState(s.myName);
  const set = (patch: Partial<S>) => {
    game.updateSettings(patch);
    onChange();
  };
  const items = s.myItems;
  const setItems = (next: string[]) => set({ myItems: next });
  const players = Math.max(1, game.activeSlots.length);

  const plan = game.preparePlan();
  const secs = items.length
    ? (planSeconds(plan, s.objectiveLength, game.gameMinutes) - (s.warmup ? 0 : warmupS(game.gameMinutes))) / (game.fast ? config.fastFactor : 1)
    : 0;
  const events = items.filter((x) => x !== 'sleigh').length;

  // The plan has the same objectives in the same order (breaks at the start/end or doubled are dropped),
  // so the n-th event in the list is the n-th objective in the plan: that tells us about solo swaps.
  const planObjectives = plan.filter((p) => p.kind === 'objective');
  let n = -1;
  const swapFor = items.map((x) => {
    if (x === 'sleigh') return undefined;
    n++;
    const p = planObjectives[n];
    return p?.kind === 'objective' && p.swappedFrom ? p.id : undefined;
  });

  const saved = s.mySessions.find((x) => x.name === name.trim());
  const isSaved = !!saved && JSON.stringify(saved.items) === JSON.stringify(items);
  const save = () => {
    const nm = name.trim();
    if (!nm || !items.length) return;
    // A new name keeps the old session too (save a copy); the same name overwrites it.
    const others = s.mySessions.filter((x) => x.name !== nm);
    set({ mySessions: [...others, { name: nm, items: [...items] }], myName: nm, order: 'mine' });
  };

  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
  };
  const setLength = (i: number, l: ObjectiveLength) => {
    const next = [...items];
    next[i] = itemKey(parseItem(items[i]).id, l);
    setItems(next);
  };

  return (
    <div className="builder">
      <div className="builder-head">
        <h1 className="heading">✏️ {tb.heading}</h1>
        <div className="builder-total">
          {items.length > 0 && <span className="builder-time">{tb.time(Math.max(1, Math.round(secs / 60)))}</span>}
          <span className="builder-count">{tb.count(events)}</span>
        </div>
        <button className="btn big gold" onClick={onClose}>{tb.done}</button>
      </div>

      <div className="builder-cols">
        {/* Every event, grouped. Tap to add it at the end. */}
        <div className="builder-pick">
          <div className="builder-q">{tb.tapToAdd}</div>
          {GROUPS.map((g) => (
            <div key={g.key} className="pick-group">
              <div className="pick-title">{tb.groups[g.key]}</div>
              <div className="pick-tiles">
                {OBJECTIVES.filter(g.has).map((o) => (
                  <button key={o.id} className="pick-tile" onClick={() => setItems([...items, itemKey(o.id, 'normal')])}>
                    {iconOf(o.id, 'pick-icon')}
                    <span className="pick-name">{nameOf(o.id)}</span>
                    {o.minPlayers > 1 && (
                      <span className={`pick-need ${players < o.minPlayers ? 'short' : ''}`}>{tb.needs(o.minPlayers)}</span>
                    )}
                  </button>
                ))}
                {g.key === 'quick' && (
                  <button className="pick-tile sleigh" onClick={() => setItems([...items, 'sleigh'])}>
                    <ObjectiveIcon id="sleigh" className="pick-icon" />
                    <span className="pick-name">{t.settings.sleighItem}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* The running order. */}
        <div className="builder-order">
          <div className="builder-q">{tb.order}</div>
          {!items.length && <div className="builder-empty">{tb.empty}</div>}
          <ol className="order-list">
            {items.map((x, i) => {
              const { id, length } = parseItem(x);
              const sleigh = id === 'sleigh';
              const len = length ?? s.objectiveLength;
              return (
                <li key={i} className={`order-row ${sleigh ? 'sleigh' : ''}`}>
                  <span className="order-num">{i + 1}</span>
                  {sleigh ? <ObjectiveIcon id="sleigh" className="order-icon" /> : iconOf(id, 'order-icon')}
                  <span className="order-name">
                    {sleigh ? t.settings.sleighItem : nameOf(id)}
                    {swapFor[i] && <span className="order-swap">{tb.swap(players, nameOf(swapFor[i]!))}</span>}
                  </span>
                  {!sleigh && hasLengths(id) ? (
                    <span className="order-len">
                      {LENGTHS.map((l) => (
                        <button key={l} className={`seg ${len === l ? 'active' : ''}`} onClick={() => setLength(i, l)}>{tb.lengths[l]}</button>
                      ))}
                    </span>
                  ) : <span className="order-len" />}
                  <span className="order-btns">
                    <button className="seg" disabled={i === 0} onClick={() => move(i, -1)} aria-label={tb.up}>▲</button>
                    <button className="seg" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={tb.down}>▼</button>
                    <button className="seg del" onClick={() => setItems(items.filter((_, k) => k !== i))} aria-label={tb.remove}>✕</button>
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="builder-save">
            <input
              className="name" value={name} placeholder={tb.namePlaceholder} maxLength={30}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
            />
            <button className={`btn big ${isSaved ? '' : 'gold'}`} disabled={!name.trim() || !items.length || isSaved} onClick={save}>
              {isSaved ? tb.saved : tb.save}
            </button>
            <button className="btn" disabled={!items.length} onClick={() => setItems([])}>{tb.clear}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
