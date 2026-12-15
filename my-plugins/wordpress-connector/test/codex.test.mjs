import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'wordpress codex '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('Codex stdio exposes read-only tools before setup and uses only the configured site', async t => {
  const dir = temp(t);
  const config = join(dir, 'connection.json');
  const mock = join(dir, 'mock.mjs');
  writeFileSync(mock, `
    globalThis.fetch = (url, opts) => {
      if (url.href !== 'https://example.test/blog/wp-json/wp/v2/users/me?_fields=id%2Cname' ||
          opts.headers.Authorization !== 'Basic ' + Buffer.from('demo:abcdefgh').toString('base64')) throw Error();
      return Response.json({ id: 9, name: 'Demo' });
    };
  `);
  writeFileSync(config, JSON.stringify({ site: 'https://example.test/blog' }));
  const client = new Client({ name: 'codex-check', version: '1' });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ['--import', mock, 'src/codex.mjs', config],
  }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(x => x.name).sort(), ['fetch', 'search', 'wordpress_verify_connection']);
  assert.ok(tools.every(x => x.annotations.readOnlyHint));
  const verify = () => client.callTool({ name: 'wordpress_verify_connection', arguments: {} });
  assert.match((await verify()).content[0].text, /尚未設定帳密/);
  writeFileSync(config, JSON.stringify({ site: 'https://example.test/blog', username: 'demo', password: 'abcd efgh' }));
  const result = await verify();
  assert.deepEqual(result.structuredContent, { site: 'https://example.test/blog', id: 9, name: 'Demo' });
  assert.doesNotMatch(JSON.stringify(result), /abcd|Basic/);
});

test('Codex installer rejects plaintext command arguments before any setup', t => {
  const dir = temp(t);
  const result = spawnSync(process.execPath, ['scripts/install-codex.mjs', '--password', 'fake-test-input'],
    { env: { ...process.env, CODEX_HOME: dir }, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr + result.stdout, /fake-test-input/);
});
