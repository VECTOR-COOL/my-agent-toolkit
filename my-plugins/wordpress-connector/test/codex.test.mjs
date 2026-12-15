import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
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
  writeFileSync(config, '{}');
  const client = new Client({ name: 'codex-check', version: '1' });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ['--import', mock, 'src/codex.mjs', config],
  }));
  const { tools } = await client.listTools();
  const reads = tools.filter(x => x.annotations.readOnlyHint);
  assert.deepEqual(reads.map(x => x.name).sort(), ['fetch', 'search', 'wordpress_verify_connection']);
  const connect = tools.find(x => x.name === 'wordpress_connect');
  assert.equal(connect.annotations.readOnlyHint, false);
  assert.deepEqual(connect.inputSchema.properties, {});
  const unsupported = await client.callTool({ name: 'wordpress_connect', arguments: {} });
  assert.equal(unsupported.isError, true);
  assert.match(unsupported.content[0].text, /不支援授權視窗/);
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

test('Codex registration accepts an optional site and never retargets saved credentials',
  { skip: process.platform === 'win32' }, t => {
    const dir = temp(t);
    const settings = join(dir, 'wordpress-rest', 'connection.json');
    const registration = join(dir, 'registration');
    writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
    writeFileSync(join(dir, 'codex'), `#!/bin/sh
case "$2" in
  list) echo '[]' ;;
  add) printf '%s\\n' "$6" "$7" > "$CODEX_HOME/registration" ;;
  get) { read -r entry; read -r settings; } < "$CODEX_HOME/registration"
       printf '{"enabled":true,"transport":{"args":["%s","%s"]}}' "$entry" "$settings" ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 });
    const install = (...args) => spawnSync('./scripts/install-codex.command', args.length ? ['--register-only', ...args] : [],
      { encoding: 'utf8', env: { ...process.env, CODEX_HOME: dir, PATH: dir + ':' + process.env.PATH } });
    const read = () => JSON.parse(readFileSync(settings, 'utf8'));
    assert.equal(install().status, 0);
    assert.deepEqual(read(), {});
    assert.equal(install('--force', '--site', 'https://example.test/blog/wp-json/').status, 0);
    assert.deepEqual(read(), { site: 'https://example.test/blog' });
    assert.equal(install('--force').status, 0);
    assert.deepEqual(read(), {});
    const saved = { site: 'https://one.test', username: 'demo', password: 'abcd efgh' };
    writeFileSync(settings, JSON.stringify(saved));
    assert.equal(install('--force').status, 0);
    assert.deepEqual(read(), saved);
    const before = readFileSync(registration, 'utf8');
    assert.equal(install('--force', '--site', 'https://two.test').status, 1);
    assert.equal(readFileSync(registration, 'utf8'), before);
    assert.deepEqual(read(), saved);
  });
