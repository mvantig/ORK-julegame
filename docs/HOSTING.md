# Hosting Erg Party on Cloudflare

The live game runs as a Cloudflare Worker named `orkjulegame` (static files only), at `orkjulegame.<account>.workers.dev` (renamed from `erg-party` on 21 Dec 2026; the name must match `"name"` in `wrangler.jsonc`).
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

## Password

`worker/index.js` is a small password gate in front of the game. It does nothing until the Worker has a
secret named `SITE_PASSWORD`. With it set, visitors get one page asking for the password; the right one sets
a cookie for a year, so each laptop types it once. Changing the password logs every laptop out.

To turn it on, change it, or turn it off (Cloudflare dashboard):

1. Workers & Pages, open `orkjulegame`, then Settings, then Variables and Secrets.
2. Add: Type **Secret**, Variable name `SITE_PASSWORD`, Value = the password. Deploy.
   (Not "Build variables" under Build: those are only for the build step.)
3. To change it: edit the value. To turn the gate off: delete the secret.

The app manifest and icons stay public, because browsers fetch them without cookies.
Offline mode still works: a laptop that opened the game with the password keeps it and plays with no internet.
With internet but no valid cookie, the offline helper shows the password page instead of the saved game.
Bluetooth to the PM5s is unchanged. For a local test, put `SITE_PASSWORD="test"` in `.dev.vars` (ignored by git)
and run `npm run build` then `npx wrangler dev`.

## ErgLab uploads

The Worker also takes ErgLab recordings at `POST /__erglab/upload` and stores them in the R2 bucket
`erg-party-erglab` (binding `ERGLAB` in `wrangler.jsonc`, switched off with `//` until the bucket exists).
Create that bucket in the dashboard first, then remove the `//`, and keep `SITE_PASSWORD` set: uploads are refused without it. Setup steps and the file format: `docs/ERGLAB.md`.
