// Offline mode for the hosted game: registers the offline helper (sw.js, written by the build), which keeps
// every file of the game on the laptop after one visit, so the game opens and plays with no internet.
// The pre-flight check reads offlineState() to show whether that is done.

export type OfflineState = 'local' | 'ready' | 'saving' | 'off';

let saving = false;

/** Start the offline helper (only in the built game; the dev server serves files itself). */
export function registerOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      const watch = (w: ServiceWorker | null) => {
        if (!w) return;
        saving = w.state === 'installing';
        w.addEventListener('statechange', () => { saving = w.state === 'installing'; });
      };
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
    }).catch(() => { /* no offline mode in this browser: the game still works online */ });
  });
}

/**
 * local: running from this laptop (start-game.bat), so no internet is needed anyway.
 * ready: every file is saved, the game opens with no internet.
 * saving: saving the files now (keep the page open a minute).
 * off: this browser can't (or the first save failed).
 */
export function offlineState(): OfflineState {
  const host = location.hostname;
  if (location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return 'local';
  if (!('serviceWorker' in navigator)) return 'off';
  if (saving) return 'saving';
  return navigator.serviceWorker.controller ? 'ready' : 'off';
}
