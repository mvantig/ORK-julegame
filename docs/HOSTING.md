# Hosting Erg Party on Cloudflare

The live game runs as a Cloudflare Worker named `erg-party` (static files only), at `erg-party.<account>.workers.dev`.
Cloudflare's dashboard set it up through Workers Builds, which runs `npm run build` and then `npx wrangler deploy`.
`wrangler.jsonc` holds the Worker settings so each deploy uses the same ones. The Pages notes below also still apply.

Erg Party is a static site (no server), so Cloudflare Pages can host it for free over HTTPS.
HTTPS is what lets Chrome and Edge connect to the PM5s with Web Bluetooth.

## Build settings

| Setting | Value |
| --- | --- |
| Framework preset | None (or Vite) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | (leave empty) |
| Node.js version | from `.node-version` (22), nothing to set |

## What the repo already does for this

- `vite.config.ts` uses `base: './'`, so the game works at any web address.
- `.node-version` pins Node 22 for the Cloudflare build.
- `public/_headers` lets browsers cache the hashed files in `/assets` for a year.
  `index.html` is always checked again, so a new push shows up on the next page load.
- There is no `404.html`, so Cloudflare sends every unknown path to `index.html`.
  The game has no page routes, it only reads settings like `?sim=all` from the address bar.

## After it is live

- Every push to `main` deploys a new version within a minute or two.
- Each pull request gets its own preview address, handy for testing before a merge.
- Bots for a test without ergs: add `?sim=all` to the address.
- Web Bluetooth: on a work laptop, open `chrome://bluetooth-internals` (or `edge://bluetooth-internals`).
  If the page says Bluetooth is blocked by policy, company IT has turned it off and the PM5s cannot connect there.

## Offline mode

The build writes `dist/sw.js` (from `tools/offline/`), a service worker that saves every file of the game
in the browser after one visit (about 20 MB, mostly music). After that the game opens and plays with no
internet. With internet, the page is still fetched first (up to 4 seconds), so a new deploy shows up on the
next load; the new files are saved in the background and the previous version is kept until the one after.
`public/_headers` makes browsers check `sw.js` on every load. The Pre-flight check in the lobby shows
"Works without internet" once the save is done. Edge and Chrome can also install the game as an app
(`manifest.webmanifest`, icons in `public/`).
