/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev server on port 5173. host 127.0.0.1 so the same address works later for Spotify.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, host: '127.0.0.1', open: true },
  test: { globals: true, environment: 'node' },
});
