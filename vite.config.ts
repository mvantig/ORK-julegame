/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { offlinePlugin } from './tools/offline/plugin.mjs';
import pkg from './package.json' with { type: 'json' };

/** Which build this is, stamped into every ErgLab recording: package version + git commit. */
function appVersion(): string {
  let commit = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.CF_PAGES_COMMIT_SHA ?? '';
  if (!commit) {
    try {
      commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch { /* not a git checkout (a zip): the version alone */ }
  }
  return commit ? `${pkg.version}+${commit.slice(0, 7)}` : pkg.version;
}

// Dev server on port 5173. host 127.0.0.1 so the same address works later for Spotify.
export default defineConfig({
  plugins: [react(), offlinePlugin()],
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
    __APP_BUILT__: JSON.stringify(new Date().toISOString()),
  },
  server: { port: 5173, host: '127.0.0.1', open: true },
  test: { globals: true, environment: 'node' },
});
