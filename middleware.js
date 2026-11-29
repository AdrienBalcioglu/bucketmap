// Protection par mot de passe unique pour un site Vercel (Routing Middleware).
// Le mot de passe vient de la variable d'environnement Vercel SITE_PASSWORD.
// Il n'est jamais écrit dans le code. Pour le changer : modifier SITE_PASSWORD
// dans Vercel puis redéployer.

export const config = {
  matcher: '/((?!_vercel|favicon\\.ico|robots\\.txt).*)',
};

const COOKIE = 'site_auth';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 jours
const LOGIN_PATH = '/__login';

function next() {
  return new Response(null, { headers: { 'x-middleware-next': '1' } });
}

async function tokenFor(password) {
  const data = new TextEncoder().encode('site-auth-v1:' + password);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

function safeRedirect(target) {
  return typeof target === 'string' && target.startsWith('/') && !target.startsWith('//') ? target : '/';
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function loginPage({ error = false, redirect = '/', status = 401, message } = {}) {
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Accès privé</title>
<style>
  :root{color-scheme:light dark;--bg:#f6f4ef;--card:#fff;--fg:#1d1d1f;--muted:#6e6e73;--accent:#1d1d1f;--err:#c62828}
  @media (prefers-color-scheme:dark){:root{--bg:#161616;--card:#222;--fg:#f2f2f2;--muted:#a1a1a6;--accent:#f2f2f2;--err:#ff6b6b}}
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,sans-serif;padding:16px}
  form{background:var(--card);padding:32px 28px;border-radius:16px;width:100%;max-width:340px;box-shadow:0 8px 30px rgba(0,0,0,.08)}
  h1{font-size:20px;margin:0 0 4px}p{margin:0 0 20px;color:var(--muted);font-size:14px}
  input{width:100%;padding:12px 14px;font:inherit;border:1px solid rgba(127,127,127,.35);border-radius:10px;background:transparent;color:inherit}
  button{margin-top:12px;width:100%;padding:12px;font:inherit;font-weight:600;border:0;border-radius:10px;background:var(--accent);color:var(--bg);cursor:pointer}
  .err{color:var(--err);font-size:14px;margin:10px 0 0}
</style></head><body>
<form method="post" action="${LOGIN_PATH}">
  <h1>🔒 Accès privé</h1>
  <p>${message ? escapeHtml(message) : 'Entre le mot de passe pour voir ce site.'}</p>
  <input type="hidden" name="next" value="${escapeHtml(redirect)}">
  <input type="password" name="password" placeholder="Mot de passe" autocomplete="current-password" autofocus required>
  <button type="submit">Entrer</button>
  ${error ? '<p class="err">Mot de passe incorrect.</p>' : ''}
</form></body></html>`;
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}

export default async function middleware(request) {
  const password = process.env.SITE_PASSWORD;
  if (!password) {
    return loginPage({ status: 503, message: "Le mot de passe du site n'est pas configuré (SITE_PASSWORD)." });
  }

  const url = new URL(request.url);
  const expected = await tokenFor(password);

  if (url.pathname === LOGIN_PATH && request.method === 'POST') {
    const form = await request.formData();
    const redirect = safeRedirect(form.get('next'));
    if (form.get('password') === password) {
      return new Response(null, {
        status: 303,
        headers: {
          location: redirect,
          'set-cookie': `${COOKIE}=${expected}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
          'cache-control': 'no-store',
        },
      });
    }
    return loginPage({ error: true, redirect });
  }

  if (readCookie(request, COOKIE) === expected) return next();

  return loginPage({ redirect: safeRedirect(url.pathname + url.search) });
}
