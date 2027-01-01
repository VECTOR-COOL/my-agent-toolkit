import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { connectWindow } from '../src/connect.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'wp dialog '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'connection.json');
  writeFileSync(file, JSON.stringify({ site: 'https://old.test', username: 'before', password: 'old password' }));
  return { file, dir, read: () => JSON.parse(readFileSync(file, 'utf8')) };
}

function post(url, path, data = {}, headers = {}) {
  const { origin, hash } = new URL(url);
  return fetch(origin + '/' + path, {
    method: 'POST', headers: {
      origin, 'x-wp-session': hash.slice(1), 'content-type': 'application/json', ...headers,
    }, body: JSON.stringify(data),
  });
}

const login = { site: 'https://blog.example.test/sub/wp-json/', username: 'demo', password: 'abcd efgh' };

test('connection window protects existing credentials and saves only after a successful retry', async t => {
  const { file, read } = fixture(t);
  const initial = read();
  const closed = [];
  const calls = [];
  const session = await connectWindow(file, status => closed.push(status), async (url, options) => {
    calls.push([url.href, options.headers.Authorization]);
    return calls.length === 1 ? new Response('', { status: 401 }) : Response.json({ id: 4, name: 'Demo' });
  });
  t.after(() => session.close());
  const { url } = session;
  const html = await (await fetch(url)).text();
  assert.match(html, /type="password"/);
  assert.doesNotMatch(html, /old password|before|old\.test/);
  const { remaining, ...prefill } = await (await post(url, 'initial')).json();
  assert.ok(remaining > 0 && remaining <= 300000);
  assert.deepEqual(prefill, { site: initial.site, replace: true });
  assert.equal((await post(url, 'connect', login, { origin: 'https://other.test' })).status, 403);
  assert.equal((await post(url, 'connect', login, { 'x-wp-session': 'wrong' })).status, 403);
  assert.equal((await post(url, 'connect', { ...login, site: 'http://insecure.test' })).status, 400);
  assert.equal(calls.length, 0);
  const failure = await post(url, 'connect', login);
  assert.equal(failure.status, 400);
  assert.doesNotMatch(await failure.text(), /abcd|Basic|demo/);
  assert.deepEqual(read(), initial);
  assert.deepEqual(await (await post(url, 'connect', login)).json(), { site: 'https://blog.example.test/sub' });
  assert.deepEqual(calls[1], ['https://blog.example.test/sub/wp-json/wp/v2/users/me?_fields=id%2Cname',
    'Basic ' + Buffer.from('demo:abcdefgh').toString('base64')]);
  assert.deepEqual(closed, ['connected']);
  assert.equal(read().site, 'https://blog.example.test/sub');
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  await assert.rejects(post(url, 'connect', login));
});

test('cancellation, concurrent changes and expiry never replace a saved connection', async t => {
  const { file, read } = fixture(t);
  const initial = read();
  const cancelled = await connectWindow(file, () => {});
  t.after(() => cancelled.close());
  assert.equal((await post(cancelled.url, 'cancel')).status, 200);
  assert.equal(cancelled.status, 'cancelled');
  assert.deepEqual(read(), initial);
  for (const expire of [false, true]) {
    const session = await connectWindow(file, () => {}, async () => {
      if (expire) session.close('expired');
      else writeFileSync(file, JSON.stringify({ site: 'https://updated.test' }));
      return Response.json({ id: 1, name: 'Demo' });
    });
    t.after(() => session.close());
    assert.equal((await post(session.url, 'connect', login)).status, expire ? 410 : 400);
    assert.deepEqual(read(), { site: 'https://updated.test' });
    session.close();
  }
});

test('Codex requests URL consent and never receives credentials through MCP', async t => {
  const { file, dir, read } = fixture(t);
  const mock = join(dir, 'mock.mjs');
  writeFileSync(mock, 'globalThis.fetch = async () => Response.json({id:3, name:"Test"});');
  const client = new Client({name:'test', version:'1'}, {capabilities:{elicitation:{url:{}}}});
  t.after(() => client.close());
  let attempts = 0;
  client.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
    assert.equal(params.mode, 'url');
    assert.equal(new URL(params.url).hostname, '127.0.0.1');
    assert.doesNotMatch(JSON.stringify(params), /old password|before|old\.test/);
    if (++attempts === 1) return { action: 'decline' };
    assert.equal((await post(params.url, 'connect', login)).status, 200);
    return { action: 'accept' };
  });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ['--import', pathToFileURL(mock).href, 'src/codex.mjs', file],
  }));
  const connect = () => client.callTool({ name: 'wordpress_connect', arguments: {} });
  assert.match((await connect()).content[0].text, /取消/);
  assert.equal(read().site, 'https://old.test');
  const result = await connect();
  assert.match(result.content[0].text, /已驗證/);
  assert.doesNotMatch(JSON.stringify(result), /abcd|Basic|demo/);
  const verified = await client.callTool({ name: 'wordpress_verify_connection', arguments: {} });
  assert.equal(verified.structuredContent.site, 'https://blog.example.test/sub');
});
