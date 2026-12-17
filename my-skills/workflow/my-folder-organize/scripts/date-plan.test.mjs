import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dateFromName, exifDate, bucket, buildPlan } from './date-plan.mjs';
import { adviseMethods } from './method-advisor.mjs';

const script = fileURLToPath(new URL('./date-plan.mjs', import.meta.url));

// 最小 JPEG：SOI + APP1(Exif, little-endian, IFD0 → ExifIFD → DateTimeOriginal) + EOI。
function jpegWithExif(stamp) {
  const t = Buffer.alloc(64);
  t.write('II', 0, 'latin1');
  t.writeUInt16LE(42, 2);
  t.writeUInt32LE(8, 4);
  t.writeUInt16LE(1, 8);
  t.writeUInt16LE(0x8769, 10); t.writeUInt16LE(4, 12); t.writeUInt32LE(1, 14); t.writeUInt32LE(26, 18);
  t.writeUInt32LE(0, 22);
  t.writeUInt16LE(1, 26);
  t.writeUInt16LE(0x9003, 28); t.writeUInt16LE(2, 30); t.writeUInt32LE(20, 32); t.writeUInt32LE(44, 36);
  t.writeUInt32LE(0, 40);
  t.write(stamp + '\0', 44, 'latin1');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]);
  const len = Buffer.alloc(2);
  len.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), len, body, Buffer.from([0xff, 0xd9])]);
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'organize-date-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const root = path.join(dir, '手機照片');
  const put = (rel, data = 'x', mtime) => {
    const dest = path.join(root, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    if (mtime) fs.utimesSync(dest, mtime, mtime);
  };
  return { dir, root, put };
}

test('日期解析：EXIF 優先，檔名日期須是真實日期且不接其他數字', () => {
  assert.equal(exifDate(jpegWithExif('2021:07:04 10:20:30')), '2021-07-04');
  assert.equal(exifDate(Buffer.from('not a jpeg')), null);
  assert.equal(exifDate(jpegWithExif('2021:02:30 00:00:00')), null);
  assert.equal(exifDate(jpegWithExif('2021:07:04').subarray(0, 20)), null);
  assert.equal(dateFromName('IMG_20230105_123456.jpg'), '2023-01-05');
  assert.equal(dateFromName('Screenshot 2024-11-30 at 09.10.png'), '2024-11-30');
  assert.equal(dateFromName('掃描_2022.03.15.pdf'), '2022-03-15');
  assert.equal(dateFromName('IMG_20231340.jpg'), null);
  assert.equal(dateFromName('訂單120230105.jpg'), null);
  assert.equal(dateFromName('2023-01_05.jpg'), null);
  assert.equal(bucket('2023-01-05', 'year'), '2023');
  assert.equal(bucket('2023-01-05', 'month'), path.join('2023', '2023-01'));
  assert.equal(bucket('2023-01-05', 'day'), path.join('2023', '2023-01-05'));
});

test('產生歸檔計畫：記錄日期來源、跳過敏感檔、空檔、同名衝突與已歸位的檔案', t => {
  const { root, put } = fixture(t);
  const old = new Date(2019, 5, 1, 12);
  put('相機.jpg', jpegWithExif('2021:07:04 10:20:30'), old);
  put('IMG_20230105_1.png', 'png', old);
  put('無日期.mp4', 'mp4', old);
  put('護照掃描.jpg', 'id', old);
  put('空.jpg', '');
  put('說明.txt', 'not media', old);
  put('sub/IMG_20230105_1.png', 'other', old);
  put(path.join('2023', '2023-01', 'IMG_20230110.png'), 'done', old);
  const plan = buildPlan({ root, to: '.', by: 'month', ext: ['.jpg', '.png', '.mp4'], recursive: false, mtime: true });
  const byFrom = new Map(plan.moves.map(m => [m.from, m]));
  assert.equal(byFrom.get('相機.jpg').to, path.join('2021', '2021-07', '相機.jpg'));
  assert.match(byFrom.get('相機.jpg').reason, /EXIF/);
  assert.equal(byFrom.get('IMG_20230105_1.png').to, path.join('2023', '2023-01', 'IMG_20230105_1.png'));
  assert.match(byFrom.get('無日期.mp4').reason, /2019-06-01（修改日/);
  assert.ok(!byFrom.has('護照掃描.jpg') && !byFrom.has('空.jpg') && !byFrom.has('說明.txt'));
  assert.equal(plan.moves.length, 3, '非遞迴時不處理子資料夾');
  for (const m of plan.moves) assert.doesNotMatch(m.reason, /重複|去重/, 'reason 不可觸發 move-plan 的去重檢查');

  const deep = buildPlan({ root, to: '整理', by: 'year', ext: ['.png'], recursive: true, mtime: false });
  const tos = deep.moves.map(m => m.to);
  assert.ok(tos.includes(path.join('整理', '2023', 'IMG_20230105_1.png')));
  assert.ok(deep.skipped.some(s => /同名/.test(s.why)), '兩個同名檔排到同一處時只排第一個');
  assert.ok(!deep.moves.some(m => m.from.startsWith('2023')) || deep.moves.every(m => m.from !== m.to));
});

test('遞迴時不進入程式專案、網頁存檔與隔離區；CLI 拒絕把計畫寫進來源', t => {
  const { dir, root, put } = fixture(t);
  put('app/package.json', '{}');
  put('app/logo_20200101.png', 'logo');
  put('頁面_files/img_20200101.png', 'asset');
  put('頁面.html', '<html>');
  put('垃圾桶/IMG_20200101.png', 'trash');
  put('相簿/IMG_20200101.png', 'keep');
  put('外部/IMG_20200202.png', 'outside');
  fs.symlinkSync(path.join(root, '外部'), path.join(root, '雲端'), 'junction');
  const plan = buildPlan({ root, to: '.', by: 'month', ext: ['.png'], recursive: true, mtime: false });
  assert.deepEqual(plan.moves.map(m => m.from).sort(), [path.join('外部', 'IMG_20200202.png'), path.join('相簿', 'IMG_20200101.png')].sort());
  assert.ok(plan.skipped.some(s => s.path === '雲端' && /連結/.test(s.why)), 'junction 不跟隨但要回報');
  assert.ok(plan.skipped.some(s => s.path === 'app'));

  const inside = spawnSync(process.execPath, [script, root, '--out', path.join(root, 'plan.json'), '--recursive'], { encoding: 'utf8' });
  assert.equal(inside.status, 1);
  assert.match(inside.stderr, /整理範圍外/);
  const out = path.join(dir, 'plan.json');
  const ok = spawnSync(process.execPath, [script, root, '--out', out, '--recursive', '--ext', 'png', '--no-mtime'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).moves.length, 2);
  const again = spawnSync(process.execPath, [script, root, '--out', out], { encoding: 'utf8' });
  assert.equal(again.status, 1, '不覆寫既有計畫');
  assert.equal(spawnSync(process.execPath, [script, root, '--out', out, '--to', '../外面'], { encoding: 'utf8' }).status, 2);
});

test('方法建議依內容輪廓排序，程式專案根目錄只建議保留', () => {
  const base = { files: 0, rootFiles: 0, topDirs: 0, maxDepth: 1, deepFiles: 0, longPaths: 0, topNames: [], rootName: '資料',
    kinds: { code: 0, media: 0, document: 0, installer: 0, archive: 0, other: 0 } };
  const pick = p => adviseMethods({ ...base, ...p }).suggestions.map(s => s.method);
  assert.deepEqual(pick({ projectRootIsSelf: true, files: 10 }), ['code-project']);
  assert.deepEqual(pick({ files: 300, rootName: 'Photos', kinds: { ...base.kinds, media: 280, other: 20 } }), ['date-archive']);
  assert.deepEqual(pick({ files: 80, rootFiles: 60, rootName: 'Downloads', kinds: { ...base.kinds, installer: 30, document: 20, other: 30 } }),
    ['inbox-triage', 'para']);
  assert.equal(pick({ files: 200, topDirs: 3, topNames: ['2024-012_甲公司官網', '2025-003_乙品牌', '共用素材'], kinds: { ...base.kinds, document: 150, other: 50 } })[0],
    'client-project');
  assert.ok(pick({ files: 5000, topDirs: 14, maxDepth: 7, kinds: { ...base.kinds, document: 2000, media: 1500, other: 1500 } }).includes('johnny-decimal'));
  assert.deepEqual(pick({ files: 30, rootFiles: 11, rootName: 'Downloads', kinds: { ...base.kinds, media: 20, other: 10 } }),
    ['inbox-triage', 'date-archive'], '下載資料夾先分流');
  assert.ok(!pick({ files: 1800, topDirs: 8, topNames: ['Win11-wallpapers', '影片專案', 'Camera Roll', '2023'], kinds: { ...base.kinds, media: 1790, other: 10 } })
    .includes('client-project'), '照片庫的作品夾與版本名不算客戶案件');
  assert.ok(pick({ files: 100, topDirs: 2, topNames: ['PRJ-1024_官網', 'Client A'], kinds: { ...base.kinds, document: 30, other: 70 } }).includes('client-project'));
  const { notes } = adviseMethods({ ...base, files: 100, topDirs: 12, deepFiles: 4, longPaths: 2, kinds: { ...base.kinds, installer: 30, other: 70 } });
  assert.equal(notes.length, 4);
});
