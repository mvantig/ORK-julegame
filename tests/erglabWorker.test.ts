// ErgLab uploads through the erg-party Worker (worker/index.js) into the R2 bucket.
import { describe, expect, it } from 'vitest';
import worker from '../worker/index.js';
import { gzip } from '../src/erglab/file';

async function cookieFor(password: string) {
  const data = new TextEncoder().encode('erg-party:' + password);
  const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `erg_party_pass=${hex}`;
}

function bucket() {
  const put: { key: string; size: number; meta: Record<string, string> }[] = [];
  return { put, binding: { put: async (key: string, body: Uint8Array, o: { customMetadata: Record<string, string> }) => { put.push({ key, size: body.length, meta: o.customMetadata }); } } };
}

const assets = { fetch: async () => new Response('game') };
const url = 'https://erg-party.example.workers.dev/__erglab/upload?id=0b5c3d2e-aaaa-bbbb-cccc-1234567890ab&day=2026-12-16';

describe('ErgLab upload route', () => {
  it('stores a session for a logged-in laptop', async () => {
    const b = bucket();
    const body = (await gzip('{"format":"erg-party-erglab"}\n')) as BodyInit;
    const res = await worker.fetch(new Request(url, { method: 'POST', body, headers: { Cookie: await cookieFor('row'), 'X-ErgLab-Ergs': '4' } }), { SITE_PASSWORD: 'row', ASSETS: assets, ERGLAB: b.binding });
    expect(res.status).toBe(201);
    expect(b.put).toHaveLength(1);
    expect(b.put[0].key).toBe('sessions/2026-12-16/0b5c3d2e-aaaa-bbbb-cccc-1234567890ab.erglab');
    expect(b.put[0].meta.ergs).toBe('4');
  });

  it('refuses without the password cookie, without a site password, without the bucket, and odd files', async () => {
    const b = bucket();
    const body = (await gzip('x')) as BodyInit;
    const env = { SITE_PASSWORD: 'row', ASSETS: assets, ERGLAB: b.binding };
    expect((await worker.fetch(new Request(url, { method: 'POST', body }), env)).status).toBe(401);
    expect((await worker.fetch(new Request(url, { method: 'POST', body, headers: { Cookie: await cookieFor('row') } }), { ASSETS: assets, ERGLAB: b.binding })).status).toBe(403);
    expect((await worker.fetch(new Request(url, { method: 'POST', body, headers: { Cookie: await cookieFor('row') } }), { SITE_PASSWORD: 'row', ASSETS: assets })).status).toBe(503);
    expect((await worker.fetch(new Request(url, { method: 'POST', body: 'plain text', headers: { Cookie: await cookieFor('row') } }), env)).status).toBe(400);
    expect((await worker.fetch(new Request(url.replace('id=0b5c', 'id=../x'), { method: 'POST', body, headers: { Cookie: await cookieFor('row') } }), env)).status).toBe(400);
    expect((await worker.fetch(new Request(url), env)).status).toBe(405);
    expect(b.put).toHaveLength(0);
  });

  it('leaves the game and the password page as they were', async () => {
    expect(await (await worker.fetch(new Request('https://x.dev/'), { ASSETS: assets })).text()).toBe('game');
    expect((await worker.fetch(new Request('https://x.dev/'), { SITE_PASSWORD: 'row', ASSETS: assets })).status).toBe(401);
  });
});
