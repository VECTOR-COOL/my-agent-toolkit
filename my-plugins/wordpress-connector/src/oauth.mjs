import { randomBytes } from 'node:crypto';
import {
  InvalidClientMetadataError, InvalidGrantError, InvalidScopeError,
  InvalidTargetError, InvalidTokenError, TemporarilyUnavailableError,
} from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { wordpress, WordPressError, siteUrl } from './wordpress.mjs';

const random = () => randomBytes(32).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const scope = 'wordpress.read';
const cookie = '__Host-wp-consent';

// Single-process deployment. Codes and tokens are opaque. Nothing goes to disk.
function expiringStore() {
  const entries = new Map();
  return {
    put(key, value, seconds) {
      if (entries.size >= 1000) throw new TemporarilyUnavailableError('Store full');
      entries.set(key, { value, expires: now() + seconds });
      setTimeout(() => entries.delete(key), seconds * 1000).unref();
    },
    get(key) {
      const entry = entries.get(key);
      if (entry && entry.expires > now()) return entry.value;
    },
    delete(key) { entries.delete(key); },
  };
}

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function consent(site, callback, nonce) {
  return `<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>連接 WordPress</title>
<style>
body{font:16px/1.6 system-ui,sans-serif;color:#17283a;background:#f3f6fa;margin:0;padding:5vh 1rem}
main{max-width:26rem;margin:auto;background:white;border:1px solid #dae2ea;border-radius:1rem;padding:2rem}
h1{font-size:1.6rem;margin:0}p{overflow-wrap:anywhere}small{color:#465a71}
label,button{display:block;margin-top:1.25rem;font-weight:600}
input,button{box-sizing:border-box;width:100%;font:inherit;padding:.65rem;border:1px solid #99aabc;border-radius:.4rem}
input{margin-top:.25rem}button{background:#16568b;color:white;cursor:pointer}
</style>
<main><h1>連接 WordPress</h1>
<p>允許 <strong>${escapeHtml(new URL(callback).origin)}</strong> 確認你的顯示名稱與帳號 ID，並搜尋及讀取已發布的文章與頁面。</p>
<form method="post" action="/consent">
<input type="hidden" name="nonce" value="${nonce}">
<label>網站網址<input type="url" name="site" value="${escapeHtml(site)}" required readonly></label>
<label>帳號<input name="username" autocomplete="username" required></label>
<label>應用程式密碼<input type="password" name="password" autocomplete="off" required></label>
<small>可保留空格。請使用專用的應用程式密碼，勿填入登入密碼。連接器會在記憶體保留授權資料，最長 24 小時。</small>
<button>驗證並允許唯讀存取</button></form></main></html>`;
}

export function createProvider({ site, resource, callbacks, request }) {
  const clients = expiringStore();
  const forms = expiringStore();
  const codes = expiringStore();
  const tokens = expiringStore();

  function validate(target, scopes = []) {
    if (target && target.href !== resource.href) throw new InvalidTargetError('Invalid resource');
    if (scopes.some(s => s && s !== scope)) throw new InvalidScopeError('Invalid scope');
  }

  function lookup(store, key, client) {
    const grant = store.get(key);
    if (!grant || grant.clientId !== client.client_id) throw new InvalidGrantError('Invalid grant');
    return grant;
  }

  function issue({ clientId, wp, until }) {
    const lifetime = until - now();
    if (lifetime <= 0) throw new InvalidGrantError('Expired grant');
    const access = random();
    const refresh = random();
    const expires = Math.min(lifetime, 3600);
    const grant = { clientId, wp, until, access, refresh, expiresAt: now() + expires };
    tokens.put(access, grant, expires);
    tokens.put(refresh, grant, lifetime);
    return { access_token: access, token_type: 'Bearer', expires_in: expires, refresh_token: refresh, scope };
  }

  function revoke(grant) {
    tokens.delete(grant.access);
    tokens.delete(grant.refresh);
  }

  return {
    clientsStore: {
      getClient: id => clients.get(id),
      registerClient(client) {
        if (!client.redirect_uris.length || client.redirect_uris.some(uri => !callbacks.includes(uri))) {
          throw new InvalidClientMetadataError('Unapproved redirect URI');
        }
        clients.put(client.client_id, client, 14 * 86400);
        return client;
      },
    },

    authorize(client, params, res) {
      validate(params.resource, params.scopes);
      const nonce = random();
      forms.put(nonce, { clientId: client.client_id, ...params }, 300);
      res.cookie(cookie, nonce, { secure: true, httpOnly: true, sameSite: 'lax', maxAge: 300000 });
      res.send(consent(site, params.redirectUri, nonce));
    },

    async consent(req, res) {
      const { nonce, site: submitted, username, password } = req.body ?? {};
      const form = forms.get(nonce);
      if (!form || req.get('origin') !== resource.origin ||
          !req.get('cookie')?.split(/;\s*/).includes(cookie + '=' + nonce)) {
        return res.status(403).send('授權已失效，請重新連線。');
      }
      forms.delete(nonce);
      try {
        if (siteUrl(submitted) !== site) throw new WordPressError('網站網址不符。');
        const wp = wordpress({ site, username, password }, request);
        await wp.verify();
        const code = random();
        codes.put(code, { ...form, wp }, 60);
        const redirect = new URL(form.redirectUri);
        redirect.searchParams.set('code', code);
        if (form.state !== undefined) redirect.searchParams.set('state', form.state);
        res.redirect(303, redirect.href);
      } catch (error) {
        if (!(error instanceof WordPressError)) throw error;
        res.status(400).type('text').send(error.message + ' 請從用戶端重新連線。');
      }
    },

    // The SDK validates the S256 verifier before calling exchangeAuthorizationCode.
    challengeForAuthorizationCode(client, code) {
      return lookup(codes, code, client).codeChallenge;
    },
    exchangeAuthorizationCode(client, code, verifier, redirect, target) {
      validate(target);
      const grant = lookup(codes, code, client);
      if (redirect !== grant.redirectUri) throw new InvalidGrantError('Invalid redirect URI');
      codes.delete(code);
      return issue({ ...grant, until: now() + 86400 });
    },
    exchangeRefreshToken(client, token, scopes, target) {
      validate(target, scopes);
      const grant = lookup(tokens, token, client);
      if (token !== grant.refresh) throw new InvalidGrantError('Invalid refresh token');
      revoke(grant);
      return issue(grant);
    },
    verifyAccessToken(token) {
      const grant = tokens.get(token);
      if (!grant || grant.access !== token) throw new InvalidTokenError('Invalid access token');
      const { clientId, expiresAt, wp } = grant;
      return { token, clientId, expiresAt, scopes: [scope], resource, extra: { wp } };
    },
    revokeToken(client, { token }) {
      const grant = tokens.get(token);
      if (grant?.clientId === client.client_id) revoke(grant);
    },
  };
}
