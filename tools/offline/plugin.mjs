// Vite plugin: after a build, writes dist/sw.js (the offline helper) with the list of every file
// the game needs, so the browser can keep them all after one visit. See sw-template.js.
// Plain JS (not TypeScript), so the game's type check needs no Node types.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Not needed to play: Cloudflare settings and the helper itself.
const SKIP = new Set(['_headers', 'sw.js']);

/** @param {string} dir @param {string} [root] @returns {string[]} */
function listFiles(dir, root = dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return listFiles(full, root);
    const rel = relative(root, full).split(sep).join('/');
    return SKIP.has(rel) ? [] : [rel];
  });
}

/** @returns {import('vite').Plugin} */
export function offlinePlugin() {
  let outDir = 'dist';
  return {
    name: 'erg-party-offline',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files = listFiles(outDir).sort();
      // The page itself is saved as "./" (the address people open), not as index.html.
      const list = ['./', ...files.filter((f) => f !== 'index.html')];
      const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(template);
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      writeFileSync(join(outDir, 'sw.js'),
        `const VERSION = ${JSON.stringify(version)};\nconst FILES = ${JSON.stringify(list)};\n${template}`);
    },
  };
}
