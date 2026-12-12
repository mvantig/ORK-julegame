// Erg Party offline helper (service worker). The build puts VERSION and FILES above this line.
// After one visit with internet, every file of the game is kept on the laptop, so the game opens
// and plays with no internet at all. With internet it still checks for a newer version first.
/* global VERSION, FILES */
const PREFIX = 'erg-party-';
const CACHE = PREFIX + VERSION;
// How long to wait for the internet before opening the saved copy (a weak phone hotspot).
const NETWORK_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Files that are already saved from the last version (same name = same content) are copied, not downloaded again.
    // 6 downloads at a time: quicker on a slow connection than one by one.
    const queue = [...FILES];
    const worker = async () => {
      for (let f = queue.shift(); f !== undefined; f = queue.shift()) {
        const url = new URL(f, self.registration.scope).href;
        const old = f === './' ? null : await caches.match(url);
        if (old) await cache.put(url, old);
        else await cache.add(new Request(url, { cache: 'reload' }));
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Keep this version and the newest one before it: a page that is still open on the old version
    // can then still load its own files (music for another rate, for example). Older ones go.
    const keys = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
    const stamps = await Promise.all(keys.map(async (k) => [k, Number((await (await caches.open(k)).match('__stamp'))?.headers.get('x-stamp') || 0)]));
    stamps.sort((a, b) => b[1] - a[1]);
    for (const [k] of stamps.slice(1)) await caches.delete(k);
    await (await caches.open(CACHE)).put('__stamp', new Response('', { headers: { 'x-stamp': String(Date.now()) } }));
    await self.clients.claim();
  })());
});

const scopeRoot = () => new URL('./', self.registration.scope).href;

async function openPage(request) {
  const saved = () => caches.open(CACHE).then((c) => c.match(scopeRoot())).then((r) => r || caches.match(scopeRoot()));
  try {
    const net = fetch(request);
    const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS, null));
    const res = await Promise.race([net, timeout]);
    if (res && res.ok) return res;
    // 401 = the site asks for its password (worker/index.js): show that page, not the saved game.
    if (res && res.status === 401) return res;
    const copy = await saved();
    if (copy) return copy;
    return res || (await net);
  } catch {
    const copy = await saved();
    if (copy) return copy;
    throw new Error('offline and not saved yet');
  }
}

async function openFile(request) {
  const hit = await caches.match(request, { ignoreSearch: true, ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === 'basic') (await caches.open(CACHE)).put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Audio can ask for part of a file (Range): let the browser handle that itself.
  if (req.headers.has('range')) return;
  if (req.mode === 'navigate') event.respondWith(openPage(req));
  else event.respondWith(openFile(req));
});
