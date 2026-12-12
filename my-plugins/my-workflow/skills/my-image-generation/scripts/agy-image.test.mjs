import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EXIT,
  PATH_MARKER,
  UNAVAILABLE_MARKER,
  buildInstruction,
  candidateDirs,
  extractImagePaths,
  findNewImages,
  outPathForType,
  parseAgyOutput,
  parseArgs,
} from './agy-image.mjs';
import { existsSync, readFileSync } from 'node:fs';

import { LIBRARY_ENV, TMP_ENV, makeWorkDir, preserveForDebug, resolveOut, workRoot } from './image-utils.mjs';

const script = fileURLToPath(new URL('agy-image.mjs', import.meta.url));

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'agy-test-'));
}

test('parseArgs 接受必要參數與選項', () => {
  const o = parseArgs(['--prompt-file', 'p.md', '--out', 'a.jpg', '--aspect', '16:9', '--ref', 'r.png', '--wait', '0', '--no-follow-up']);
  assert.equal(o.promptFile, 'p.md');
  assert.equal(o.aspect, '16:9');
  assert.deepEqual(o.refs, ['r.png']);
  assert.equal(o.wait, 0);
  assert.equal(o.followUp, false);
  assert.equal(o.timeout, 420);
});

test('parseArgs 擋掉錯誤輸入', () => {
  assert.throws(() => parseArgs(['--out', 'a.jpg']), /--prompt/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--prompt-file', 'p', '--out', 'a.jpg']), /擇一/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.gif']), /副檔名/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.jpg', '--aspect', '7:3']), /--aspect/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.jpg', '--timeout', '0']), /正數/);
  assert.throws(() => parseArgs(['--bogus']), /不認得/);
  assert.equal(parseArgs(['--check']).check, true);
});

test('buildInstruction 要求等子代理、回報路徑，並帶比例與參考圖', () => {
  const s = buildInstruction('  a cat  ', { aspect: '4:3', refNames: ['refs/ref-1.png'] });
  assert.match(s, /image-generator/);
  assert.match(s, /WAIT/);
  assert.match(s, /Aspect ratio: 4:3/);
  assert.match(s, /refs\/ref-1\.png/);
  assert.ok(s.includes(PATH_MARKER));
  assert.ok(s.includes(UNAVAILABLE_MARKER));
  assert.ok(s.endsWith('PROMPT:\na cat'));
});

test('parseAgyOutput 略過前面的記錄行', () => {
  const o = parseAgyOutput('log line {not json\n{"status":"SUCCESS","conversation_id":"abc","response":"ok {x}"}\n');
  assert.equal(o.status, 'SUCCESS');
  assert.equal(o.conversation_id, 'abc');
  assert.equal(parseAgyOutput('no json here'), null);
});

test('extractImagePaths 讀 IMAGE_PATH 行與 file:/// 連結', () => {
  const r = `done\n${PATH_MARKER} C:\\Users\\A B\\x.jpg\nsee [img](file:///C:/Users/Jane%20Doe/y.png)`;
  assert.deepEqual(extractImagePaths(r), ['C:\\Users\\A B\\x.jpg', 'C:/Users/Jane Doe/y.png']);
  assert.deepEqual(extractImagePaths('nothing'), []);
});

test('findNewImages 只回傳時間之後的圖檔，新的在前，不掃子資料夾', () => {
  const d = tempDir();
  try {
    const old = join(d, 'old.jpg');
    const a = join(d, 'a.jpg');
    const b = join(d, 'b.png');
    for (const f of [old, a, b, join(d, 'note.txt')]) writeFileSync(f, 'x');
    mkdirSync(join(d, 'refs'));
    writeFileSync(join(d, 'refs', 'ref-1.png'), 'x');
    const now = Date.now() / 1000;
    utimesSync(old, now - 3600, now - 3600);
    utimesSync(a, now - 10, now - 10);
    utimesSync(b, now, now);
    const hits = findNewImages([d, join(d, 'missing')], (now - 60) * 1000).map((h) => h.path);
    assert.deepEqual(hits, [b, a]);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('candidateDirs 先列工作目錄與本次對話，再列之後有變動的其他對話', () => {
  const brain = tempDir();
  try {
    for (const n of ['conv', 'other-new', 'other-old']) mkdirSync(join(brain, n));
    const now = Date.now() / 1000;
    utimesSync(join(brain, 'other-old'), now - 3600, now - 3600);
    const dirs = candidateDirs(brain, 'conv', (now - 60) * 1000, 'WORK');
    assert.deepEqual(dirs, ['WORK', join(brain, 'conv'), join(brain, 'other-new')]);
  } finally {
    rmSync(brain, { recursive: true, force: true });
  }
});

test('outPathForType 讓副檔名跟實際格式一致', () => {
  assert.equal(outPathForType('x/a.png', 'jpeg'), 'x/a.jpg');
  assert.equal(outPathForType('x/a.jpeg', 'jpeg'), 'x/a.jpeg');
  assert.equal(outPathForType('x/a.jpg', 'jpeg'), 'x/a.jpg');
  assert.equal(outPathForType('x/a.jpg', 'png'), 'x/a.png');
});

test('workRoot 與 makeWorkDir 依 MY_IMAGE_GEN_TMPDIR 決定暫存位置', () => {
  const d = tempDir();
  try {
    const root = join(d, 'shared', 'tmp');
    assert.equal(workRoot({ [TMP_ENV]: root }), root);
    assert.equal(workRoot({}), tmpdir());
    const w = makeWorkDir('agy-image', { [TMP_ENV]: root });
    assert.ok(w.startsWith(join(root, 'agy-image-')));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('resolveOut：只給檔名且設了媒體庫才放進媒體庫', () => {
  const lib = join(tmpdir(), 'lib');
  assert.equal(resolveOut('a.png', { [LIBRARY_ENV]: lib }), join(lib, 'a.png'));
  assert.equal(resolveOut(join('x', 'a.png'), { [LIBRARY_ENV]: lib }), join('x', 'a.png'));
  assert.equal(resolveOut('a.png', {}), 'a.png');
  assert.equal(resolveOut('a.png', { [LIBRARY_ENV]: '  ' }), 'a.png');
});

test('preserveForDebug：把失敗的本機暫存搬到共用暫存', () => {
  const d = tempDir();
  try {
    const local = join(d, 'local', 'codex-image-x');
    mkdirSync(local, { recursive: true });
    writeFileSync(join(local, 'last-message.txt'), 'boom');
    const shared = join(d, 'shared');
    const dest = preserveForDebug(local, { [TMP_ENV]: shared });
    assert.equal(dest, join(shared, 'codex-image-x'));
    assert.equal(readFileSync(join(dest, 'last-message.txt'), 'utf8'), 'boom');
    assert.equal(existsSync(local), false);
    // 已在共用暫存下就不動
    assert.equal(preserveForDebug(dest, { [TMP_ENV]: shared }), dest);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('CLI：參數錯誤回結束碼 1，--help 回 0', () => {
  const bad = spawnSync(process.execPath, [script, '--out', 'a.jpg'], { encoding: 'utf8' });
  assert.equal(bad.status, EXIT.USAGE);
  const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /agy-image\.mjs/);
});

test('CLI：AGY_BIN 指到不存在的檔案時回結束碼 2', () => {
  const r = spawnSync(process.execPath, [script, '--check'], {
    encoding: 'utf8', env: { ...process.env, AGY_BIN: join(tmpdir(), 'no-such-agy.exe') },
  });
  assert.equal(r.status, EXIT.AGY_UNAVAILABLE);
  assert.match(r.stderr, /找不到 agy/);
});
