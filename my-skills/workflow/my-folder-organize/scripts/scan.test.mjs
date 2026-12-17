import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./scan.mjs', import.meta.url));

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'organize-scan-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const root = path.join(dir, '專案 A');
  const output = path.join(dir, 'report.json');
  const file = (name, value) => {
    const dest = path.join(root, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, value);
    return dest;
  };
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const scan = (...args) => {
    const proc = run(root, '--out', output, ...args);
    assert.equal(proc.status, 0, proc.stderr);
    return { ...JSON.parse(fs.readFileSync(output, 'utf8')), stdout: proc.stdout };
  };
  return { dir, root, output, file, run, scan };
}

test('專案盤點保留版本、格式與不同用途，只列出同用途的全檔副本候選', t => {
  const { file, scan } = fixture(t);
  const entries = {
    '報價單_v1.xlsx': 'draft', '報價單_v2.xlsx': 'draft', '報價單_final.pdf': 'final',
    '2026-12-15_提案.docx': 'source', '提案_20261216.pdf': 'export',
    '客戶乙/提案_v1.docx': 'source', '備份/報價單.xlsx': 'draft', '資料庫.sql.gz': 'db',
    '參考資料/樣本.pdf': 'same', '參考資料/樣本 (1).pdf': 'same', '參考資料/樣本 - 複製.pdf': 'same',
    '交付/結案.pdf': 'report', '交付/結案副本.pdf': 'report',
    '會議記錄.docx': 'notes', '不明.xyz': 'unknown', '空.txt': '', '垃圾桶/舊文件.txt': 'notes',
  };
  for (const [name, content] of Object.entries(entries)) file(name, content);
  const { project, duplicates, totals, errors } = scan('--project');
  assert.deepEqual(errors, []);
  assert.equal(project.items.length, totals.files);
  assert.equal(totals.files, Object.keys(entries).length - 1);
  const items = new Map(project.items.map(i => [i.path, i]));
  assert.equal(items.get('報價單_v1.xlsx').category, '報價與合約');
  assert.equal(items.get('報價單_v2.xlsx').version, 'v2');
  assert.equal(items.get('報價單_final.pdf').version, 'final');
  assert.equal(items.get(path.normalize('備份/報價單.xlsx')).category, '備份');
  assert.equal(items.get('資料庫.sql.gz').category, '備份');
  assert.equal(items.get('會議記錄.docx').category, '文件與往來');
  assert.equal(items.get('不明.xyz').category, '待確認');
  assert.equal(project.series.length, 2);
  assert.equal(project.series.find(g => g.name === '報價單').paths.length, 3);
  assert.equal(project.series.find(g => g.name === '提案').paths.length, 2);
  assert.deepEqual(project.summary, { verifiedGroups: 4, unverifiedGroups: 0, protectedGroups: 3, candidateGroups: 1, duplicateBytes: 8 });
  assert.equal(duplicates.find(g => g.review === 'candidate').paths.length, 3);
  assert.ok(duplicates.find(g => g.paths.includes('2026-12-15_提案.docx')).reasons.includes('跨目錄'));
});

test('超限只列疑似，頭尾相同但中段不同絕不列入已驗證', t => {
  const { file, scan, output } = fixture(t);
  const a = Buffer.alloc(140000);
  file('A.pdf', a);
  file('B.pdf', a);
  a[70000]++;
  file('C.pdf', a);
  const first = scan('--project', '--max-hash-mb', '0.1');
  assert.equal(first.duplicates[0].review, 'unverified');
  assert.equal(first.project.summary.duplicateBytes, 0);
  assert.equal(first.duplicates[0].paths.length, 3);
  const second = scan('--dupes', '--force');
  assert.equal(second.duplicates.length, 1);
  assert.equal(second.duplicates[0].verified, true);
  assert.deepEqual(second.duplicates[0].paths.sort(), ['A.pdf', 'B.pdf']);
  assert.ok(!second.project);
  assert.ok(fs.existsSync(output));
});

test('掃描根也可能是程式專案，成組檔、硬連結和敏感檔受保護', t => {
  const { file, scan, root } = fixture(t);
  file('package.json', '{}');
  file('網頁.htm', 'abc');
  file('網頁.files/照片.png', 'abc');
  file('網站.zip', 'abc');
  file('網站/提案.docx', 'abc');
  const ref = file('示例.txt', 'abc');
  fs.linkSync(ref, path.join(root, '副本.txt'));
  file('.env', 'fixture-unique-value');
  file('密碼.txt', 'fixture-unique-value');
  const { units, project, duplicates, stdout } = scan('--project');
  assert.deepEqual(units.projectRoots, ['.']);
  assert.ok(project.items.every(i => i.protections.includes('程式專案')));
  assert.equal(project.items.filter(i => i.protections.includes('成組單位')).length, 4);
  assert.equal(project.items.filter(i => i.protections.includes('硬連結')).length, 2);
  assert.equal(project.items.filter(i => i.protections.includes('敏感檔名')).length, 2);
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].review, 'protected');
  assert.ok(!stdout.includes('fixture-unique-value'));
});

test('--out 限掃描樹外且拒絕祖先連結、已存在的檔案及硬連結', t => {
  const { root, dir, file, output, run } = fixture(t);
  const dest = file('案/範例.pdf', 'original');
  const report = path.join(root, 'report.json');
  const link = path.join(dir, 'alias');
  fs.symlinkSync(root, link, 'junction');
  const expectFailure = (...args) => {
    const proc = run(...args);
    assert.equal(proc.status, 1, proc.stdout);
  };
  expectFailure(root, '--out', report);
  expectFailure(root, '--out', dest, '--force');
  expectFailure(path.join(link, '案'));
  expectFailure(root, '--out', path.join(link, '案', 'report.json'), '--force');
  assert.ok(!fs.existsSync(report));
  fs.writeFileSync(output, 'previous');
  expectFailure(root, '--out', output);
  assert.equal(fs.readFileSync(output, 'utf8'), 'previous');
  const hardLink = path.join(dir, 'hardlink');
  fs.linkSync(dest, hardLink);
  expectFailure(root, '--force', '--out', hardLink);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'original');
});

test('大量重複檔保留完整清單，限制終端摘要', t => {
  const { file, scan } = fixture(t);
  for (let i = 0; i < 120; i++) file('範本_' + String(i).padStart(3, '0') + '.txt', 'identical');
  const { stdout, project, duplicates } = scan('--project', '--list', '2');
  assert.equal(duplicates[0].paths.length, 120);
  assert.equal(project.summary.duplicateBytes, 119 * 9);
  assert.ok(stdout.length < 1000);
});

test('不同專案目錄、歷史資料及有相同內容的跨格式檔全數保護', t => {
  const { file, scan } = fixture(t);
  file('甲/示例.txt', 'client');
  file('乙/示例.txt', 'client');
  file('v1/規格書.pdf', 'historic');
  file('v1/規格書 (1).pdf', 'historic');
  file('規格書.docx', 'formats');
  file('規格書.pdf', 'formats');
  file('程式/.git/config', 'project');
  file('程式/文件.txt', 'project');
  const { units, project, duplicates } = scan('--project');
  assert.deepEqual(units.projectRoots, ['程式']);
  assert.equal(project.summary.protectedGroups, 4);
  assert.equal(project.summary.duplicateBytes, 0);
  for (const reason of ['跨目錄', '版本或歷史紀錄', '不同格式', '程式專案']) {
    assert.ok(duplicates.some(g => g.reasons.includes(reason)));
  }
});

test('盤點輸出內容輪廓與整理方法建議', t => {
  const { file, scan } = fixture(t);
  for (let i = 0; i < 25; i++) file(`IMG_${i}.jpg`, 'p' + i);
  file('深/一/二/三/四.txt', 'deep');
  file('app/package.json', '{}');
  const { profile, advice, stdout } = scan();
  assert.equal(profile.rootFiles, 25);
  assert.equal(profile.kinds.media, 25);
  assert.equal(profile.kinds.code, 1);
  assert.equal(profile.deepFiles, 1);
  assert.equal(profile.topDirs, 2);
  assert.equal(advice.suggestions[0].method, 'date-archive');
  assert.ok(advice.suggestions.some(s => s.method === 'inbox-triage'));
  assert.match(stdout, /建議整理方法/);
});
