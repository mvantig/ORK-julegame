// Phase 1b: send finished sessions to the club's ErgLab store (a Cloudflare R2 bucket behind the
// erg-party Worker, see worker/index.js). Only the hosted site has that address; anywhere else
// (start-game.bat on a laptop, no internet) the files simply wait in the browser and go next time.

import type { SessionMeta } from './types';
import type { UploadResult } from './recorder';

export const UPLOAD_PATH = '/__erglab/upload';

export async function uploadSession(meta: SessionMeta, bytes: Uint8Array): Promise<UploadResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'failed';
  const h = meta.header;
  const url = `${UPLOAD_PATH}?id=${encodeURIComponent(meta.id)}&day=${h.startedAt.slice(0, 10)}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      body: bytes as BodyInit,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-ErgLab-Ergs': String(meta.ergs),
        'X-ErgLab-Pm5s': String(meta.pm5s),
        'X-ErgLab-App': h.app.version,
        'X-ErgLab-Podium': meta.podium ? '1' : '0',
      },
    });
    if (res.status === 201) return 'ok'; // the Worker's answer; anything else that is "fine" is not our server
    if (res.ok) return 'no-server';
    // 404/405: not the hosted site (a local copy). 503: uploads not switched on in Cloudflare yet.
    // 401/403: no password set on the site, or this laptop is not logged in.
    if (res.status === 404 || res.status === 405) return 'no-server';
    if (res.status === 503 || res.status === 401 || res.status === 403) return 'off';
    return 'failed';
  } catch {
    return 'failed';
  }
}
