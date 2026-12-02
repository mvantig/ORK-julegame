// Connecting ergs in the lobby: which tile "Connect next erg" fills.
import { describe, expect, it } from 'vitest';
import { ErgManager } from '../src/erg/manager';
import { GameMachine } from '../src/game/machine';
import { connectNextTarget } from '../src/ui/connectNext';

function lobby(modes: ('off' | 'bot' | 'pm5')[]) {
  const g = new GameMachine();
  g.press('space'); // lobby
  g.updateSettings({ ergCount: modes.length });
  modes.forEach((m, i) => g.setSlot((i + 1) as 1, { mode: m }));
  const ergs = new ErgManager(g);
  ergs.sync();
  return { g, ergs };
}

describe('connect next erg', () => {
  it('fills an empty tile first', () => {
    const { g, ergs } = lobby(['bot', 'off', 'bot']);
    expect(connectNextTarget(g, ergs)).toEqual({ slot: 2, add: false });
  });
  it('then a tile waiting for its PM5', () => {
    const { g, ergs } = lobby(['bot', 'pm5', 'bot']);
    expect(connectNextTarget(g, ergs)).toEqual({ slot: 2, add: false });
  });
  it('then replaces a bot with the real erg', () => {
    const { g, ergs } = lobby(['bot', 'bot']);
    expect(connectNextTarget(g, ergs)).toEqual({ slot: 1, add: false });
  });
  it('adds a tile when every tile has a real erg, and stops at 8', () => {
    const a = lobby(['pm5']);
    // a PM5 that is connecting is left alone
    a.ergs.pm5(1)!.status = 'connected';
    expect(connectNextTarget(a.g, a.ergs)).toEqual({ slot: 2, add: true });
    const b = lobby(Array(8).fill('pm5'));
    for (let s = 1; s <= 8; s++) b.ergs.pm5(s as 1)!.status = 'connected';
    expect(connectNextTarget(b.g, b.ergs)).toBeNull();
  });
});
