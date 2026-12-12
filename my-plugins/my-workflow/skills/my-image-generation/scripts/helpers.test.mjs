import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { findCandidates, parseArgs as parseCollect, parseSince, waitForDownloads } from './collect-download.mjs';
import { detectImageType, extForType, imageSize, isSafeBaseName, nextFreePath } from './image-utils.mjs';
import { parseArgs as parseRecord, recordPathFor, renderRecord } from './write-record.mjs';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const tempDir = (n) => mkdtempSync(join(tmpdir(), `${n}-`));

function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

// 最小 JPEG：SOI、一段 APP0、SOF0（寬高）、EOI。
function jpeg(w, h) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.alloc(19);
  sof.writeUInt16BE(0xffc0, 0);
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(h, 5);
  sof.writeUInt16BE(w, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])]);
}

function webpVp8x(w, h) {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'ascii');
  b.write('WEBP', 8, 'ascii');
  b.write('VP8X', 12, 'ascii');
  b.writeUIntLE(w - 1, 24, 3);
  b.writeUIntLE(h - 1, 27, 3);
  return b;
}

test('image-utils：格式、副檔名、尺寸', () => {
  assert.equal(detectImageType(png(1, 1)), 'png');
  assert.equal(detectImageType(jpeg(1, 1)), 'jpeg');
  assert.equal(detectImageType(webpVp8x(1, 1)), 'webp');
  assert.equal(detectImageType(Buffer.from('not an image at all')), null);
  assert.equal(extForType('jpeg'), 'jpg');
  assert.equal(extForType('gif'), null);
  assert.deepEqual(imageSize(png(1672, 941)), { width: 1672, height: 941 });
  assert.deepEqual(imageSize(jpeg(2752, 1536)), { width: 2752, height: 1536 });
  assert.deepEqual(imageSize(webpVp8x(800, 600)), { width: 800, height: 600 });
  assert.equal(imageSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2, 0, 0, 0, 0, 0, 0])), null);
});

test('image-utils：nextFreePath 加版號、isSafeBaseName 擋危險字元', () => {
  const taken = new Set([join('d', 'a.png'), join('d', 'a-v2.png')]);
  assert.equal(nextFreePath('d', 'a', 'png', (p) => taken.has(p)), join('d', 'a-v3.png'));
  assert.equal(nextFreePath('d', 'b', 'jpg', (p) => taken.has(p)), join('d', 'b.jpg'));
  assert.ok(isSafeBaseName('2026-11-18-wfh-cover'));
  for (const bad of ['../x', 'A', 'a b', '-a', 'a/b', 'a.png', '']) assert.equal(isSafeBaseName(bad), false, bad);
});

test('collect-download：參數與時間解析', () => {
  assert.equal(parseSince('1794937237122'), 1794937237122);
  assert.equal(parseSince('2026-11-18T01:40:00Z'), Date.parse('2026-11-18T01:40:00Z'));
  assert.throws(() => parseSince('yesterday'), /有效時間/);
  assert.throws(() => parseCollect(['--name', 'a']), /--since/);
  assert.throws(() => parseCollect(['--since', '1794937237122', '--name', '../evil']), /小寫英數/);
  assert.throws(() => parseCollect(['--since', '1794937237122', '--name', 'a', '--count', '0']), /正整數/);
  assert.equal(parseCollect(['--now']).now, true);
  const o = parseCollect(['--since', '1794937237122', '--name', 'a', '--count', '2']);
  assert.equal(o.count, 2);
  assert.equal(o.outDir, 'generated-images');
});

test('collect-download：只挑 since 之後、已完成、檔頭是圖片的檔案', () => {
  const dir = tempDir('dl');
  const since = Date.now();
  writeFileSync(join(dir, 'guid-123.tmp'), jpeg(10, 10)); // Gemini 實測的 .tmp 圖片
  writeFileSync(join(dir, 'movie.mp4'), Buffer.from('....ftypisom........'));
  writeFileSync(join(dir, 'half.png.crdownload'), png(5, 5)); // 下載中
  writeFileSync(join(dir, 'old.png'), png(5, 5));
  const old = (since - 60_000) / 1000;
  utimesSync(join(dir, 'old.png'), old, old);
  const found = findCandidates(dir, since);
  assert.deepEqual(found.map((f) => [f.name, f.type]), [['guid-123.tmp', 'jpeg']]);
});

test('collect-download：等不到時回 null', async () => {
  const dir = tempDir('dl-empty');
  const r = await waitForDownloads({ dir, since: Date.now(), count: 1, waitSec: 1, intervalMs: 200 });
  assert.equal(r, null);
});

test('collect-download CLI：複製成正確副檔名、加版號、不動原檔', () => {
  const dl = tempDir('dl-cli');
  const out = tempDir('out-cli');
  const since = Date.now() - 1000;
  const src = join(dl, 'a6fb4b73-f4e2.tmp');
  writeFileSync(src, jpeg(2752, 1536));
  writeFileSync(join(out, 'cover.jpg'), 'existing');
  const r = spawnSync(process.execPath, [here('collect-download.mjs'), '--since', String(since), '--name', 'cover',
    '--dir', dl, '--out-dir', out, '--wait', '5'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const res = JSON.parse(r.stdout).results[0];
  assert.equal(res.file, join(out, 'cover-v2.jpg'));
  assert.equal(res.format, 'jpeg');
  assert.equal(res.width, 2752);
  assert.equal(readFileSync(join(out, 'cover.jpg'), 'utf8'), 'existing');
  assert.ok(existsSync(src), '下載資料夾的原檔不可刪除');
});

test('collect-download CLI：找不到圖片回結束碼 4', () => {
  const dl = tempDir('dl-none');
  const r = spawnSync(process.execPath, [here('collect-download.mjs'), '--since', String(Date.now()), '--name', 'x',
    '--dir', dl, '--out-dir', tempDir('o'), '--wait', '1'], { encoding: 'utf8' });
  assert.equal(r.status, 4);
});

test('write-record：參數檢查與紀錄內容', () => {
  assert.throws(() => parseRecord(['--image', 'a.png', '--prompt-file', 'p', '--route', 'midjourney']), /--route/);
  assert.throws(() => parseRecord(['--image', 'a.png', '--append']), /--note/);
  assert.throws(() => parseRecord(['--image', 'a.png', '--route', 'gemini-web']), /--prompt-file/);
  assert.equal(recordPathFor(join('g', 'x.jpg')), join('g', 'x.prompt.md'));
  const md = renderRecord({ imageName: 'x.jpg', date: '2026-11-18', route: 'gemini-web', format: 'jpeg',
    width: 2752, height: 1536, bytes: 10, brief: '- 用途：封面', prompt: 'A cat.\n' });
  assert.match(md, /途徑：gemini-web/);
  assert.match(md, /2752×1536/);
  assert.match(md, /模型：（未記錄）/);
  assert.match(md, /```text\nA cat\.\n```/);
  assert.match(md, /- 2026-11-18：初版/);
});

test('write-record CLI：建立、拒絕覆寫、追加修改紀錄', () => {
  const dir = tempDir('rec');
  const img = join(dir, '2026-11-18-cat.png');
  const prompt = join(dir, 'p.txt');
  writeFileSync(img, png(100, 50));
  writeFileSync(prompt, 'A cat under the moon.');
  const run = (...a) => spawnSync(process.execPath, [here('write-record.mjs'), ...a], { encoding: 'utf8' });
  let r = run('--image', img, '--prompt-file', prompt, '--route', 'codex-cli', '--date', '2026-11-18');
  assert.equal(r.status, 0, r.stderr);
  const rec = join(dir, '2026-11-18-cat.prompt.md');
  assert.match(readFileSync(rec, 'utf8'), /100×50/);
  r = run('--image', img, '--prompt-file', prompt, '--route', 'codex-cli');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /已存在/);
  r = run('--image', img, '--append', '--note', '背景改成夜空', '--date', '2026-11-19');
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(rec, 'utf8'), /- 2026-11-19：背景改成夜空\n$/);
});
