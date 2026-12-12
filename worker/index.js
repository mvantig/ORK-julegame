// Erg Party password gate (Cloudflare Worker in front of the game's files).
//
// Off until a secret named SITE_PASSWORD is added to the erg-party Worker in the Cloudflare dashboard.
// With it set, a visitor sees one small page asking for the password. The right password sets a cookie
// that lasts a year, so each laptop types it once. Changing the password logs everyone out.
//
// Offline play still works: the offline helper (sw.js) keeps the game on the laptop after the first visit
// with the password, and sends a "please log in" page straight through instead of the saved game.
// Plain JS, no packages, so Cloudflare's build needs nothing extra.

const COOKIE = 'erg_party_pass';
const LOGIN_PATH = '/__login';
const YEAR_SECONDS = 365 * 24 * 60 * 60;
// Needed before the password: browsers fetch the app manifest and its icons without cookies.
const PUBLIC = new Set(['/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', '/favicon.ico']);

/** The cookie holds a hash of the password, never the password itself. */
async function token(password) {
  const data = new TextEncoder().encode('erg-party:' + password);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings in the same time whatever they hold. */
function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return '';
}

/** Only paths on this site, so the login page can't send people somewhere else. */
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function loginPage(next, wrong) {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Erg Party</title>
<style>
  html,body{height:100%;margin:0}
  body{display:flex;align-items:center;justify-content:center;background:#0d1b2a;color:#fff;
    font:20px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
  form{background:#1b2d45;padding:40px 48px;border-radius:20px;text-align:center;max-width:360px;width:80%}
  h1{margin:0 0 8px;font-size:36px}
  p{margin:0 0 24px;color:#c7d3e3}
  input,button{font:inherit;width:100%;box-sizing:border-box;padding:14px 16px;border-radius:12px;border:0}
  input{margin-bottom:16px;text-align:center}
  button{background:#e63946;color:#fff;font-weight:700;cursor:pointer}
  .wrong{color:#ffb4b4;margin:0 0 16px}
</style></head>
<body><form method="post" action="${LOGIN_PATH}">
  <h1>Erg Party</h1>
  <p>Type the club password to open the game.</p>
  ${wrong ? '<p class="wrong">That password is not right. Try again.</p>' : ''}
  <input type="hidden" name="next" value="${escapeHtml(next)}">
  <input type="password" name="password" placeholder="Password" autofocus required autocomplete="current-password">
  <button type="submit">Open the game</button>
</form></body></html>`;
  return new Response(html, {
    status: 401,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

export default {
  async fetch(request, env) {
    const password = env.SITE_PASSWORD;
    // No password set in Cloudflare: the game is open, exactly as before.
    if (!password) return env.ASSETS.fetch(request);

    const url = new URL(request.url);
    const expected = await token(password);

    if (url.pathname === LOGIN_PATH && request.method === 'POST') {
      const form = await request.formData().catch(() => null);
      const typed = String(form?.get('password') ?? '');
      const next = safeNext(form?.get('next'));
      if (!same(await token(typed), expected)) return loginPage(next, true);
      return new Response(null, {
        status: 303,
        headers: {
          Location: next,
          'Set-Cookie': `${COOKIE}=${expected}; Max-Age=${YEAR_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (PUBLIC.has(url.pathname) || same(readCookie(request, COOKIE), expected)) {
      return env.ASSETS.fetch(request);
    }
    return loginPage(url.pathname + url.search, false);
  },
};
