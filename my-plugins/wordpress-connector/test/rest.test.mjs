import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import spec from '../openapi.json' with { type: 'json' };
import { wordpress, siteUrl } from '../src/wordpress.mjs';

const credentials = {
  site: 'https://example.test/blog/wp-json/',
  username: '測試 user',
  password: ' abcd  efgh ijkl\u00a0mnop qrst uvwx ',
};

test('OpenAPI exposes four GET operations, Basic security and no credential parameters', () => {
  assert.equal(spec.openapi, '3.1.0');
  assert.deepEqual(spec.security, [{ wordpressBasic: [] }]);
  assert.deepEqual(spec.components.securitySchemes.wordpressBasic, { type: 'http', scheme: 'basic' });
  assert.equal(spec.servers[0].url, 'https://example.invalid/wp-json/wp/v2');
  assert.deepEqual(Object.keys(spec.paths).sort(), ['/pages', '/posts', '/search', '/users/me']);
  const ids = new Set();
  for (const path of Object.values(spec.paths)) {
    assert.deepEqual(Object.keys(path), ['get']);
    assert.equal(path.get.security, undefined);
    for (const param of path.get.parameters) {
      const resolved = param.$ref ? spec.components.parameters[param.$ref.split('/').at(-1)] : param;
      assert.equal(resolved.in, 'query');
      assert.doesNotMatch(resolved.name, /password|username|authorization|site|url/i);
    }
    ids.add(path.get.operationId);
  }
  assert.equal(ids.size, 4);
  for (const name of ['mcp.json', '.mcp.json']) {
    assert.equal(existsSync(new URL('../' + name, import.meta.url)), false);
  }
});

test('REST client sends only approved site requests, preserving the account and compacting the password', async () => {
  const calls = [];
  const wp = wordpress(credentials, (url, options) => {
    const path = url.pathname.replace('/blog/wp-json/wp/v2', '');
    calls.push(path);
    assert.equal(url.origin, 'https://example.test');
    assert.equal(options.redirect, 'error');
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('測試 user:abcdefghijklmnopqrstuvwx').toString('base64'));
    assert.doesNotMatch(url.href, /abcd|Basic/);
    for (const entry of spec.paths[path].get.parameters) {
      const p = entry.$ref ? spec.components.parameters[entry.$ref.split('/').at(-1)] : entry;
      if (p.required) assert.ok(p.schema.enum.includes(url.searchParams.get(p.name)));
    }
    if (path === '/users/me') return Response.json({ id: 1, name: 'Tester' });
    if (path === '/search') {
      assert.equal(url.searchParams.get('search'), '茶 & 咖啡');
      return Response.json([{ id: 42, subtype: 'post', title: 'Tea' }]);
    }
    assert.equal(url.searchParams.get('include'), '42');
    return Response.json([{ id: 42, status: 'publish', title: { rendered: 'Tea' },
      content: { rendered: 'Hello', protected: path === '/pages' } }]);
  });
  const { results } = await wp.search('茶 & 咖啡');
  assert.equal((await wp.fetch(results[0].id)).text, 'Hello');
  await assert.rejects(wp.fetch('page:42'), /密碼保護/);
  assert.deepEqual(calls, ['/users/me', '/search', '/users/me', '/posts', '/users/me', '/pages']);
});

test('no unsafe site or arbitrary URL, no anonymous fallback after an authentication error', async () => {
  for (const url of ['http://example.test', 'https://a:b@example.test', 'https://example.test/?q=data']) {
    assert.throws(() => siteUrl(url));
  }
  let calls = 0;
  const wp = wordpress(credentials, () => {
    calls++;
    return Response.json({ message: credentials.password }, { status: 401 });
  });
  await assert.rejects(wp.fetch('https://other.test'), /ID/);
  await assert.rejects(wp.search(''), error => /拒絕/.test(error.message) && !error.message.includes('abcd'));
  assert.equal(calls, 1);
});

test('REST CLI works without starting MCP or printing credentials', () => {
  const mock = `globalThis.fetch = (url, options) => {
    if (url.href !== 'https://example.test/blog/wp-json/wp/v2/users/me?_fields=id%2Cname') throw Error();
    return Response.json({ id: 9, name: 'Tester' });
  };`;
  const result = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(mock), 'src/rest.mjs', 'verify',
  ], {
    encoding: 'utf8',
    cwd: new URL('..', import.meta.url),
    env: { WP_URL: credentials.site, WP_USERNAME: credentials.username, WP_APPLICATION_PASSWORD: credentials.password },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { id: 9, name: 'Tester', site: 'https://example.test/blog' });
});
