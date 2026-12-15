import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createApp } from '../src/http.mjs';
import { wordpress, siteUrl } from '../src/wordpress.mjs';

const site = 'https://example.org/blog';
const username = '編輯 user';
const password = '  abcd  efgh ijkl mnop qrst uvwx ';
const credentials = { site, username, password };
const env = {
  WP_URL: site,
  MCP_ORIGIN: 'https://mcp.example.org',
  MCP_REDIRECT_URIS: 'https://agent.example.org/callback',
};

function fakeWordPress(url, options) {
  assert.equal(url.origin, 'https://example.org');
  assert.equal(options.redirect, 'error');
  assert.equal(options.method ?? 'GET', 'GET');
  const basic = Buffer.from(options.headers.Authorization.slice(6), 'base64').toString();
  const [account, secret] = basic.split(':');
  if (secret !== 'abcdefghijklmnopqrstuvwx') return Response.json({}, { status: 401 });
  switch (url.pathname) {
    case '/blog/wp-json/wp/v2/users/me':
      return Response.json({ id: 3, name: account, email: 'private@example.org' });
    case '/blog/wp-json/wp/v2/search':
      assert.equal(url.searchParams.get('search'), '貓 & 狗');
      return Response.json([{ id: 4, subtype: 'page', title: 'Pets', url: site + '/pets' }]);
    case '/blog/wp-json/wp/v2/pages':
      assert.equal(url.searchParams.get('include'), '4');
      assert.equal(url.searchParams.get('status'), 'publish');
      return Response.json([{ id: 4, status: 'publish', title: { rendered: 'Pets' },
        content: { rendered: '<p>貓</p>' }, link: site + '/pets' }]);
    case '/blog/wp-json/wp/v2/posts':
      return Response.json([{ id: 8, status: 'draft', content: { rendered: 'private' } }]);
    default:
      throw new Error('Unexpected request');
  }
}

test('HTTPS, site subdirectories and REST root normalization', () => {
  for (const suffix of ['', '/', '/wp-json/', '/wp-json/wp/v2/']) {
    assert.equal(siteUrl(site + suffix), site);
  }
  for (const bad of ['', 'http://example.org', 'https://user:pass@example.org', site + '?a', site + '#x']) {
    assert.throws(() => siteUrl(bad), /HTTPS/);
  }
  for (const bad of [{ username: '  ' }, { username: 'a:b' }, { password: '  ' }]) {
    assert.throws(() => wordpress({ ...credentials, ...bad }));
  }
});

test('Basic auth accepts grouped and ungrouped passwords, preserving username spaces', async () => {
  for (const value of [password, password.replaceAll(' ', ''), password.replaceAll(' ', '\u00a0')]) {
    const wp = wordpress({ ...credentials, password: value }, fakeWordPress);
    assert.deepEqual(await wp.verify(), { site, id: 3, name: username });
  }
});

test('search and fetch are read-only and restricted to public posts and pages', async () => {
  const wp = wordpress(credentials, fakeWordPress);
  const { results } = await wp.search('貓 & 狗');
  assert.equal(results[0].id, 'page:4');
  assert.equal((await wp.fetch(results[0].id)).text, '<p>貓</p>');
  await assert.rejects(wp.fetch('post:8'), /已發布/);
  await assert.rejects(wp.fetch('../users'), /ID/);
});

test('failed login cannot fall back to anonymous search or leak upstream errors', async () => {
  const wp = wordpress({ ...credentials, password: 'wrong' }, fakeWordPress);
  await assert.rejects(wp.search('貓 & 狗'), /拒絕存取/);
  for (const request of [
    () => { throw new Error(password); },
    () => new Response(password, { status: 500 }),
    () => new Response(password),
    () => Response.json({}),
  ]) {
    await assert.rejects(wordpress(credentials, request).verify(), e => !e.message.includes(password));
  }
});

test('stdio launches from the portable MCP manifest and advertises read-only tools', async t => {
  const { default: config } = await import('../adapters/mcp/mcp.json', { with: { type: 'json' } });
  const { command, args } = config.mcpServers['my-wordpress-rest'];
  const client = new Client({ name: 'test', version: '1' });
  const transport = new StdioClientTransport({
    command, args: args.map(arg => arg.replace('${PLUGIN_ROOT}', process.cwd())),
    env: { WP_URL: site, WP_USERNAME: username, WP_APPLICATION_PASSWORD: password },
  });
  t.after(() => client.close());
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ['fetch', 'search', 'wordpress_verify_connection']);
  assert.ok(tools.every(tool => tool.annotations.readOnlyHint));
  assert.doesNotMatch(JSON.stringify(tools), /password/i);
});

// Simulate a TLS reverse proxy preserving the external Host header.
async function serve(t, upstream = fakeWordPress) {
  const server = createApp(env, upstream).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  return (path, body, headers = {}) => new Promise((resolve, reject) => {
    const req = httpRequest({
      host: '127.0.0.1', port: server.address().port, path, method: body ? 'POST' : 'GET',
      headers: { host: 'mcp.example.org', accept: 'application/json, text/event-stream',
        'content-type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json',
        ...headers },
    }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ text, status: res.statusCode, headers: res.headers,
        json: () => JSON.parse(text) }));
    });
    req.on('error', reject);
    req.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
}

const form = fields => new URLSearchParams(fields).toString();
const callback = env.MCP_REDIRECT_URIS;
const resource = env.MCP_ORIGIN + '/mcp';
const rpc = (method, params) => ({ jsonrpc: '2.0', id: 1, method, params });
const bearer = token => ({ authorization: 'Bearer ' + token });

async function authorize(send, login = credentials) {
  const registration = await send('/register', { redirect_uris: [callback], token_endpoint_auth_method: 'none' });
  assert.equal(registration.status, 201, registration.text);
  const { client_id } = registration.json();
  const code_verifier = randomBytes(32).toString('base64url');
  const code_challenge = createHash('sha256').update(code_verifier).digest('base64url');
  const auth = await send('/authorize?' + form({ client_id, redirect_uri: callback, resource,
    code_challenge, code_challenge_method: 'S256', response_type: 'code', state: 'state' }));
  assert.equal(auth.status, 200, auth.text);
  assert.equal(auth.headers['referrer-policy'], 'same-origin');
  const nonce = auth.text.match(/name="nonce" value="([^"]+)"/)[1];
  const headers = { origin: env.MCP_ORIGIN, cookie: auth.headers['set-cookie'][0].split(';')[0] };
  const fields = form({ nonce, ...login });
  assert.equal((await send('/consent', fields)).status, 403);
  const consent = await send('/consent', fields, headers);
  assert.equal((await send('/consent', fields, headers)).status, 403);
  if (consent.status !== 303) return { consent };
  const redirect = new URL(consent.headers.location);
  assert.equal(redirect.searchParams.get('state'), 'state');
  const exchange = { client_id, code_verifier, redirect_uri: callback, resource,
    grant_type: 'authorization_code', code: redirect.searchParams.get('code') };
  assert.equal((await send('/token', form({ ...exchange, code_verifier: 'wrong' }))).status, 400);
  const response = await send('/token', form(exchange));
  assert.equal(response.status, 200, response.text);
  assert.equal((await send('/token', form(exchange))).status, 400);
  return { client_id, ...response.json() };
}

test('OAuth discovery, login, isolation, Streamable HTTP, rotation and revocation', async t => {
  const send = await serve(t);
  const unauthorized = await send('/mcp', rpc('tools/list'));
  assert.equal(unauthorized.status, 401);
  assert.match(unauthorized.headers['www-authenticate'], /oauth-protected-resource\/mcp/);
  assert.equal((await send('/.well-known/oauth-protected-resource/mcp')).json().resource, resource);
  assert.equal((await send('/.well-known/oauth-authorization-server')).json().issuer, env.MCP_ORIGIN + '/');
  const a = await authorize(send);
  const b = await authorize(send, { ...credentials, username: 'second' });
  const call = (token, name, args = {}) => send('/mcp', rpc('tools/call', { name, arguments: args }), bearer(token));
  const init = await send('/mcp', rpc('initialize', {
    protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' },
  }), bearer(a.access_token));
  assert.equal(init.json().result.serverInfo.name, 'my-wordpress-connector');
  for (const [grant, name] of [[a, username], [b, 'second']]) {
    const response = await call(grant.access_token, 'wordpress_verify_connection');
    assert.equal(response.json().result.structuredContent.name, name);
    assert.doesNotMatch(response.text, /abcd|private@example.org|Basic /);
  }
  const search = await call(a.access_token, 'search', { query: '貓 & 狗' });
  assert.equal(search.json().result.structuredContent.results[0].id, 'page:4');
  assert.equal((await call(a.refresh_token, 'search')).status, 401);
  const refresh = form({ client_id: a.client_id, grant_type: 'refresh_token', refresh_token: a.refresh_token });
  const rotated = (await send('/token', refresh)).json();
  assert.equal((await send('/token', refresh)).status, 400);
  assert.equal((await call(a.access_token, 'wordpress_verify_connection')).status, 401);
  assert.equal((await call(rotated.access_token, 'wordpress_verify_connection')).status, 200);
  await send('/revoke', form({ client_id: a.client_id, token: rotated.refresh_token }));
  assert.equal((await call(rotated.access_token, 'wordpress_verify_connection')).status, 401);
});

test('OAuth rejects unapproved redirects, site substitution and wrong credentials', async t => {
  let calls = 0;
  const send = await serve(t, (...args) => { calls++; return fakeWordPress(...args); });
  assert.equal((await send('/register', { redirect_uris: ['https://other.example.org'] })).status, 400);
  assert.equal((await authorize(send, { ...credentials, site: 'https://other.example.org' })).consent.status, 400);
  assert.equal(calls, 0);
  assert.equal((await authorize(send, { ...credentials, password: 'wrong' })).consent.status, 400);
  assert.equal(calls, 1);
});
