// Where ErgLab keeps sessions on the laptop: the browser's own database (IndexedDB), written in small
// chunks every few seconds so a crash loses at most a few seconds. MemoryStore does the same in tests.

import type { SessionMeta } from './types';

export interface ErgLabStore {
  putMeta(meta: SessionMeta): Promise<void>;
  addChunk(id: string, seq: number, lines: string): Promise<void>;
  list(): Promise<SessionMeta[]>;
  chunks(id: string): Promise<string[]>;
  remove(id: string): Promise<void>;
}

export class MemoryStore implements ErgLabStore {
  metas = new Map<string, SessionMeta>();
  data = new Map<string, Map<number, string>>();
  async putMeta(meta: SessionMeta) { this.metas.set(meta.id, structuredClone(meta)); }
  async addChunk(id: string, seq: number, lines: string) {
    if (!this.data.has(id)) this.data.set(id, new Map());
    this.data.get(id)!.set(seq, lines);
  }
  async list() { return [...this.metas.values()].map((m) => structuredClone(m)); }
  async chunks(id: string) {
    const m = this.data.get(id);
    return m ? [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l) : [];
  }
  async remove(id: string) { this.metas.delete(id); this.data.delete(id); }
}

const DB = 'erg-party-erglab';

export class IdbStore implements ErgLabStore {
  private db: Promise<IDBDatabase>;
  constructor() {
    this.db = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: ['id', 'seq'] });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  private async tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
    const db = await this.db;
    return new Promise<T>((resolve, reject) => {
      const t = db.transaction(stores, mode);
      const req = fn(t);
      t.oncomplete = () => resolve(req ? req.result : (undefined as T));
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  async putMeta(meta: SessionMeta) { await this.tx(['sessions'], 'readwrite', (t) => t.objectStore('sessions').put(meta)); }
  async addChunk(id: string, seq: number, lines: string) {
    await this.tx(['chunks'], 'readwrite', (t) => t.objectStore('chunks').put({ id, seq, lines }));
  }
  async list() { return this.tx<SessionMeta[]>(['sessions'], 'readonly', (t) => t.objectStore('sessions').getAll()); }
  async chunks(id: string) {
    const rows = await this.tx<{ seq: number; lines: string }[]>(['chunks'], 'readonly', (t) =>
      t.objectStore('chunks').getAll(IDBKeyRange.bound([id, -Infinity], [id, Infinity])));
    return rows.sort((a, b) => a.seq - b.seq).map((r) => r.lines);
  }
  async remove(id: string) {
    await this.tx(['sessions', 'chunks'], 'readwrite', (t) => {
      t.objectStore('sessions').delete(id);
      t.objectStore('chunks').delete(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
    });
  }
}

/** The browser's database if there is one, else memory (lost on reload, but the game never notices). */
export function defaultStore(): ErgLabStore {
  try {
    if (typeof indexedDB !== 'undefined') return new IdbStore();
  } catch { /* blocked (private window): fall through */ }
  return new MemoryStore();
}
