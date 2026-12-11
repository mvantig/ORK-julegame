// Offline mode: the build writes sw.js with every file the game needs (see tools/offline).
// @ts-expect-error: Node's own module (the game has no Node types; this file only runs in Vitest)
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
// @ts-expect-error: as above
import { tmpdir } from 'node:os';
// @ts-expect-error: as above
import { join } from 'node:path';
// @ts-expect-error: plain JS build tool, no types
import { offlinePlugin } from '../tools/offline/plugin.mjs';

function build(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'erg-offline-'));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  const plugin = offlinePlugin() as unknown as { configResolved: (c: unknown) => void; closeBundle: () => void };
  plugin.configResolved({ build: { outDir: dir } });
  plugin.closeBundle();
  const sw: string = readFileSync(join(dir, 'sw.js'), 'utf8');
  return {
    version: JSON.parse(sw.match(/const VERSION = (".*?");/)![1]) as string,
    files: JSON.parse(sw.match(/const FILES = (\[.*?\]);/)![1]) as string[],
    sw,
  };
}

describe('offline helper (sw.js)', () => {
  it('lists every game file, the page as ./, and leaves out Cloudflare settings', () => {
    const out = build({ 'index.html': '<p>', 'assets/a-123.js': 'x', 'assets/race-24.ogg': 'y', '_headers': 'h', 'icon.svg': 's' });
    expect(out.files).toEqual(['./', 'assets/a-123.js', 'assets/race-24.ogg', 'icon.svg']);
    expect(out.sw).toContain("addEventListener('fetch'");
  });

  it('gets a new version when any file changes, so laptops pick up new builds', () => {
    const a = build({ 'index.html': '<p>', 'assets/a.js': 'one' });
    const b = build({ 'index.html': '<p>', 'assets/a.js': 'two' });
    const c = build({ 'index.html': '<p>', 'assets/a.js': 'one' });
    expect(a.version).not.toBe(b.version);
    expect(a.version).toBe(c.version);
  });
});
