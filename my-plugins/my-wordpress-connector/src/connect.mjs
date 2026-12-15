import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import express from 'express';
import { siteUrl, wordpress, WordPressError } from './wordpress.mjs';

const lifetime = 5 * 60_000;

// A URL elicitation keeps credentials out of the model and the MCP transcript.
// Only the user's browser can submit the form. There is no site tool argument.
export async function connectWindow(settings, onClose, request = fetch) {
  const original = readFileSync(settings, 'utf8');
  const previous = JSON.parse(original);
  const site = previous.site ? siteUrl(previous.site) : '';
  const secret = randomUUID();
  const app = express();
  let busy = false;
  let outcome;
  const expires = Date.now() + lifetime;
  let origin;
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
    });
    if ('http://' + req.get('host') !== origin || outcome) return res.sendStatus(403);
    if (req.method === 'POST' && (req.get('origin') !== origin ||
        req.get('x-wp-session') !== secret || !req.is('application/json'))) return res.sendStatus(403);
    next();
  });
  app.get('/', (req, res) => res.type('html').send(readFileSync(new URL('connect.html', import.meta.url))));
  app.get('/connect.js', (req, res) => res.type('js').send(readFileSync(new URL('connect.js', import.meta.url))));
  app.post('/initial', (req, res) => res.json({ site, replace: !!previous.password, remaining: Math.max(0, expires - Date.now()) }));
  app.post('/cancel', (req, res) => {
    if (busy) return res.sendStatus(409);
    res.json({});
    close('cancelled');
  });
  app.post('/connect', express.json({ limit: '4kb' }), async (req, res) => {
    if (busy || outcome) return res.sendStatus(409);
    busy = true;
    try {
      const { site, username, password } = req.body ?? {};
      const config = { site: siteUrl(site), username: typeof username === 'string' ? username.trim() : '', password };
      await wordpress(config, request).verify();
      if (Date.now() >= expires) close('expired');
      if (outcome || res.destroyed) return res.sendStatus(410);
      if (readFileSync(settings, 'utf8') !== original) throw new WordPressError('設定已變更，請重新啟動連線。');
      const pending = settings + '.' + randomUUID();
      try {
        writeFileSync(pending, JSON.stringify(config), { flag: 'wx', mode: 0o600 });
        renameSync(pending, settings);
      } catch {
        try { unlinkSync(pending); } catch { /* no pending file */ }
        throw new WordPressError('無法儲存設定，請確認檔案權限。');
      }
      res.json({ site: config.site });
      close('connected');
    } catch (error) {
      res.status(400).json({ error: error instanceof WordPressError ? error.message : '無法完成驗證。' });
    } finally {
      busy = false;
    }
  });
  app.use((error, req, res, next) => res.status(400).json({ error: '請檢查輸入格式與長度。' }));
  const listener = app.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  origin = 'http://127.0.0.1:' + listener.address().port;
  const timer = setTimeout(() => close('expired'), lifetime);
  function close(status = 'cancelled') {
    if (outcome) return;
    outcome = status;
    clearTimeout(timer);
    listener.close();
    onClose(status);
  }
  // The fragment never travels in a request URL or a referrer.
  return { url: origin + '/#' + secret, close, get status() { return outcome; } };
}

export function registerConnect(server, settings) {
  const protocol = server.server;
  let pending = false;
  let active;
  const onClose = protocol.onclose;
  protocol.onclose = () => {
    active?.close();
    onClose?.();
  };
  server.registerTool('wordpress_connect', {
    description: '使用者要求連接 WordPress 或更換站點時，開啟一次性授權視窗。請勿在對話索取帳密。',
    inputSchema: {}, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  }, async (_, extra) => {
    const reply = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
    if (!protocol.getClientCapabilities()?.elicitation?.url) {
      return reply('此用戶端不支援授權視窗。請勿透過對話輸入密碼。', true);
    }
    if (pending) return reply('已有連線視窗等待操作，請完成或取消。');
    pending = true;
    const elicitationId = randomUUID();
    let session;
    const abort = () => session?.close();
    try {
      const notify = protocol.createElicitationCompletionNotifier(elicitationId);
      session = await connectWindow(settings, status => {
        pending = false;
        active = undefined;
        extra.signal.removeEventListener('abort', abort);
        if (status === 'connected') notify().catch(() => {});
      });
      active = session;
      if (extra.signal.aborted) {
        session.close();
        return reply('已取消連線。');
      }
      extra.signal.addEventListener('abort', abort, { once: true });
      const result = await protocol.elicitInput({
        mode: 'url', elicitationId, url: session.url,
        message: '連接 WordPress。請在同一台電腦的授權視窗填入網站網址、帳號與應用程式密碼。五分鐘內有效。',
      }, { timeout: lifetime, signal: extra.signal, relatedRequestId: extra.requestId });
      if (result.action !== 'accept') session.close();
      if (session.status === 'connected') return reply('已驗證並儲存 WordPress 連線。');
      if (session.status) return reply('連線已取消或逾時。');
      return reply('等待使用者在授權視窗完成連線，尚未驗證。');
    } catch {
      if (session) session.close();
      else pending = false;
      return reply('無法開啟授權視窗或已逾時。請勿透過對話輸入密碼。', true);
    }
  });
}
