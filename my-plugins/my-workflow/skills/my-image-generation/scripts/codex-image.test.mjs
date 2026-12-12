import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EXIT,
  UNAVAILABLE_MARKER,
  buildInstruction,
  parseArgs,
  quoteForCmd,
} from './codex-image.mjs';
import { detectImageType, imageSize as pngSize } from './image-utils.mjs';

const script = fileURLToPath(new URL('codex-image.mjs', import.meta.url));

function pngHeader(width, height) {
  const buf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

test('parseArgs 接受 prompt 檔與輸出路徑', () => {
  const o = parseArgs(['--prompt-file', 'p.md', '--out', 'a.png', '--ref', 'r1.png', '--ref', 'r2.jpg']);
  assert.equal(o.promptFile, 'p.md');
  assert.equal(o.out, 'a.png');
  assert.deepEqual(o.refs, ['r1.png', 'r2.jpg']);
  assert.equal(o.timeout, 600);
  assert.equal(o.overwrite, false);
});

test('parseArgs 拒絕缺漏與衝突的參數', () => {
  assert.throws(() => parseArgs(['--out', 'a.png']), /--prompt/);
  assert.throws(() => parseArgs(['--prompt', 'x']), /--out/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--prompt-file', 'p', '--out', 'a.png']), /擇一/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.gif']), /副檔名/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.png', '--timeout', '0']), /正數/);
  assert.throws(() => parseArgs(['--bogus']), /不認得/);
  assert.throws(() => parseArgs(['--out']), /需要一個值/);
});

test('parseArgs 的 --help 與 --check 不需要其他參數', () => {
  assert.equal(parseArgs(['--help']).help, true);
  assert.equal(parseArgs(['--check']).check, true);
});

test('detectImageType 依檔頭辨識格式', () => {
  assert.equal(detectImageType(pngHeader(10, 10)), 'png');
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'jpeg');
  assert.equal(detectImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'binary')), 'webp');
  assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(detectImageType(Buffer.alloc(3)), null);
});

test('pngSize 讀出寬高', () => {
  assert.deepEqual(pngSize(pngHeader(1254, 720)), { width: 1254, height: 720 });
  assert.equal(pngSize(Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0])), null);
});

test('buildInstruction 包含檔名、禁止程式繪圖與不可用標記', () => {
  const text = buildInstruction('  A cat under the moon.  ', 'cat.png');
  assert.match(text, /"cat\.png"/);
  assert.match(text, /Do not draw/);
  assert.ok(text.includes(UNAVAILABLE_MARKER));
  assert.ok(text.endsWith('A cat under the moon.'));
});

test('quoteForCmd 為含空白路徑加引號並拒絕雙引號', () => {
  assert.equal(quoteForCmd('exec'), 'exec');
  assert.equal(quoteForCmd('C:\\Users\\Jane Doe\\x.png'), '"C:\\Users\\Jane Doe\\x.png"');
  assert.equal(quoteForCmd('a&b'), '"a&b"');
  assert.throws(() => quoteForCmd('a"b'), /雙引號/);
});

test('CLI 參數錯誤時回結束碼 1，--help 回 0', () => {
  const bad = spawnSync(process.execPath, [script, '--out', 'a.png'], { encoding: 'utf8' });
  assert.equal(bad.status, EXIT.USAGE);
  assert.match(bad.stderr, /需要 --prompt/);
  const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, EXIT.OK);
  assert.match(help.stdout, /用法/);
});
