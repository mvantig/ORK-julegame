// Names never go into an ErgLab file. Each person on an erg becomes "Rower <slot>" (a pair:
// "Rower 3a & Rower 3b"), everywhere: commands, voice lines, results, the CSV, personal-best keys.
// Matching ignores case (best keys are lower case) and only replaces whole words.

import { personNames } from '../game/baseline';
import type { PlayerSlot } from '../game/machine';

export class Anonymizer {
  private pairs: { re: RegExp; to: string }[] = [];
  private key = '';

  /** Rebuild the name list from the slots (cheap when nothing changed). */
  update(slots: PlayerSlot[], extra: string[] = []) {
    const key = slots.map((s) => s.names).join('\u0001') + '\u0002' + extra.join('\u0001');
    if (key === this.key) return;
    this.key = key;
    const map = new Map<string, string>();
    for (const s of slots) {
      const persons = personNames(s.names);
      persons.forEach((p, i) => {
        const name = p.trim();
        if (name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), persons.length > 1 ? `Rower ${s.slot}${'ab'[i]}` : `Rower ${s.slot}`);
      });
      const whole = s.names.trim();
      if (whole && !map.has(whole.toLowerCase())) map.set(whole.toLowerCase(), slotLabel(s));
    }
    extra.forEach((n, i) => {
      const name = n.trim();
      if (name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), `Person ${i + 1}`);
    });
    // Longest first, so "Kari Nordmann" is replaced before "Kari".
    this.pairs = [...map.entries()]
      .sort((a, b) => b[0].length - a[0].length)
      .map(([name, to]) => ({ re: new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'giu'), to }));
  }

  text(s: string): string {
    let out = s;
    for (const { re, to } of this.pairs) {
      re.lastIndex = 0;
      out = out.replace(re, (m) => (m === m.toLowerCase() && m !== m.toUpperCase() ? to.toLowerCase() : to));
    }
    return out;
  }

  /** A deep copy with every string (and object key) anonymized. */
  value<T>(v: T): T {
    return this.walk(v) as T;
  }

  private walk(v: unknown): unknown {
    if (typeof v === 'string') return this.text(v);
    if (Array.isArray(v)) return v.map((x) => this.walk(x));
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) if (typeof x !== 'function') out[this.text(k)] = this.walk(x);
      return out;
    }
    return v;
  }
}

/** What a slot's names field becomes in the file. Keeps a pair a pair. */
export function slotLabel(s: Pick<PlayerSlot, 'slot' | 'names'>): string {
  const persons = personNames(s.names);
  return persons.length > 1 ? `Rower ${s.slot}a & Rower ${s.slot}b` : `Rower ${s.slot}`;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
