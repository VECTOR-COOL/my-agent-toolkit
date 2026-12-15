import express from 'express';
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createProvider } from './oauth.mjs';
import { createServer } from './tools.mjs';
import { siteUrl, WordPressError } from './wordpress.mjs';

export function createApp(env, request = fetch) {
  const site = siteUrl(env.WP_URL);
  const issuerUrl = URL.parse(env.MCP_ORIGIN);
  if (issuerUrl?.protocol !== 'https:' || issuerUrl.href !== issuerUrl.origin + '/') {
    throw new WordPressError('MCP_ORIGIN 必須是 HTTPS 來源網址，不含路徑。');
  }
  const callbacks = (env.MCP_REDIRECT_URIS || '').split(',').map(s => s.trim());
  const origins = new Set([issuerUrl.origin]);
  for (const callback of callbacks) {
    const url = URL.parse(callback);
    if (url?.protocol !== 'https:' || url.hash || url.username || url.password) {
      throw new WordPressError('請設定 MCP_REDIRECT_URIS，僅允許可信任的 HTTPS 回呼網址。');
    }
    origins.add(url.origin);
  }
  const resource = new URL('/mcp', issuerUrl);
  const provider = createProvider({ site, resource, callbacks, request });
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (req.get('host') !== issuerUrl.host) return res.sendStatus(403);
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    });
    next();
  });
  app.use(mcpAuthRouter({
    provider, issuerUrl, resourceServerUrl: resource,
    clientRegistrationOptions: { clientSecretExpirySeconds: 14 * 86400 },
    resourceName: 'WordPress', scopesSupported: ['wordpress.read'],
  }));
  app.post('/consent', express.urlencoded({ extended: false, limit: '4kb' }), provider.consent);

  app.use('/mcp', (req, res, next) => {
    if (req.get('origin') && !origins.has(req.get('origin'))) return res.sendStatus(403);
    next();
  }, requireBearerAuth({
    verifier: provider, expectedResource: resource, requiredScopes: ['wordpress.read'],
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource),
  }));
  app.post('/mcp', express.json({ limit: '64kb' }), async (req, res) => {
    const server = createServer(req.auth.extra.wp);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => server.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all('/mcp', (req, res) => res.set('Allow', 'POST').sendStatus(405));
  app.use((error, req, res, next) => {
    if (res.headersSent) return res.end();
    res.sendStatus(error.status === 400 ? 400 : 500);
  });
  return app;
}
