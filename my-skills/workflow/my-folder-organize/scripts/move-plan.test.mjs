import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const script = fileURLToPath(new URL('./move-plan.mjs', import.meta.url));
const digest = text => createHash('sha256').update(text).digest('hex');
const dup = { from: '副本.pdf', to: '垃圾桶/重複/副本.pdf', duplicateOf: '主本.pdf', sha256: digest('abc') };

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'move-safe-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, '專案 文件');
  fs.mkdirSync(root);
  const file = rel => path.join(root, rel);
  const put = (rel, content = 'abc') => {
    fs.mkdirSync(path.dirname(file(rel)), { recursive: true });
    fs.writeFileSync(file(rel), content);
  };
  const plan = path.join(tmp, 'plan.json');
  const manifest = file('垃圾桶/_整理紀錄/log.json');
  function run(moves, args = [], { fail = false, log = manifest, hook = '', targetRoot } = {}) {
    if (moves) fs.writeFileSync(plan, JSON.stringify({ sourceRoot: root, targetRoot, moves }));
    const preload = hook ? ['--import', 'data:text/javascript,' + encodeURIComponent("import fs from 'node:fs';" + hook)] : [];
    const result = spawnSync(process.execPath, [...preload, script, ...(moves ? ['--plan', plan, '--manifest', log] : ['--undo', log]), ...args], { encoding: 'utf8' });
    assert.equal(result.status, fail ? 1 : 0, result.stderr + result.stdout);
    return result.stderr;
  }
  return { file, put, run, manifest, root, tmp };
}

test('指定主本、預演唯讀、隔離副本、還原，原路徑衝突時不覆寫', t => {
  const { file, put, run, manifest } = fixture(t);
  put(dup.from);
  put(dup.duplicateOf);
  run([dup]);
  assert.ok(!fs.existsSync(manifest) && !fs.existsSync(file('垃圾桶')));
  run([dup], ['--apply']);
  assert.equal(fs.readFileSync(file(dup.duplicateOf), 'utf8'), 'abc');
  assert.equal(fs.readFileSync(file(dup.to), 'utf8'), 'abc');
  assert.equal(JSON.parse(fs.readFileSync(manifest)).entries[0].status, 'ok');
  run(null);
  assert.ok(!fs.existsSync(file(dup.from)));
  run(null, ['--apply']);
  assert.equal(fs.readFileSync(file(dup.from), 'utf8'), 'abc');
  put(dup.to, '新檔');
  run(null, ['--apply'], { fail: true });
  assert.equal(fs.readFileSync(file(dup.to), 'utf8'), '新檔');
});

test('拒絕變動後同大小的檔案、缺雜湊、移走或錯置主本', t => {
  const { file, put, run, manifest } = fixture(t);
  put(dup.from);
  put(dup.duplicateOf);
  run([dup]);
  put(dup.duplicateOf, 'xyz');
  assert.match(run([dup], ['--apply'], { fail: true }), /SHA-256/);
  put(dup.duplicateOf);
  for (const moves of [
    [{ ...dup, sha256: undefined }], [{ ...dup, duplicateOf: dup.from }],
    [{ ...dup, to: '正式/副本.pdf' }], [dup, { from: dup.duplicateOf, to: '其他.pdf' }],
  ]) run(moves, ['--apply'], { fail: true });
  assert.ok(!fs.existsSync(manifest) && fs.existsSync(file(dup.from)));
});

test('拒絕路徑逃逸、重疊與紀錄衝突，不拆開網頁或程式專案', t => {
  const { put, run, file, manifest } = fixture(t);
  put('old/file');
  put('page.htm');
  put('page_files/img');
  put('repo/.git/config');
  put('repo/docs/note');
  for (const from of ['../plan.json', 'repo/docs/note', 'page.htm', 'page_files/img']) {
    run([{ from, to: 'new' }], ['--apply'], { fail: true });
  }
  const m = { from: 'old', to: 'new' };
  for (const log of [file('old/log'), file('new/log'), file('old/file')]) run([m], ['--apply'], { fail: true, log });
  run([m, { from: 'old/file', to: 'other' }], ['--apply'], { fail: true });
  put('package.json');
  assert.match(run([m], ['--apply'], { fail: true }), /程式專案/);
  assert.ok(!fs.existsSync(manifest) && fs.existsSync(file('old/file')));
});

test('阻擋祖先 junction 出現在來源、目的地、紀錄', t => {
  const { tmp, file, put, run } = fixture(t);
  const outside = path.join(tmp, 'outside');
  fs.mkdirSync(path.join(outside, 'sub'), { recursive: true });
  fs.symlinkSync(outside, file('link'), 'junction');
  fs.writeFileSync(path.join(outside, 'sub/data'), 'abc');
  put('a');
  for (const [from, to, log] of [['link/sub/data', 'b'], ['a', 'link/sub/b'], ['a', 'b', file('link/sub/log')]]) {
    assert.match(run([{ from, to }], ['--apply'], { fail: true, log }), /junction/);
  }
  assert.deepEqual(fs.readdirSync(path.join(outside, 'sub')), ['data']);
});

test('強制走複製流程，保留空目錄與內容並可還原', t => {
  const { file, put, run, tmp } = fixture(t);
  put('old/甲/文件 (1).xlsx');
  fs.mkdirSync(file('old/空'));
  const targetRoot = path.join(tmp, 'target');
  run([{ from: 'old', to: 'new' }], ['--apply', '--force-copy'], { targetRoot });
  assert.ok(fs.existsSync(path.join(targetRoot, 'new/空')));
  assert.ok(!fs.existsSync(file('old')));
  run(null, ['--apply', '--force-copy']);
  assert.equal(fs.readFileSync(file('old/甲/文件 (1).xlsx'), 'utf8'), 'abc');
  assert.ok(fs.existsSync(file('old/空')));
});

for (const [name, hook, expected] of [
  ['複製時目的檔突然出現', "const copy=fs.copyFileSync;fs.copyFileSync=(s,d,f)=>{fs.writeFileSync(d,'NEW');copy(s,d,f)}", 'NEW'],
  ['複製時同大小內容損壞', "fs.copyFileSync=(s,d)=>fs.writeFileSync(d,'BAD')", 'BAD'],
]) test(name + '時停止並保留兩端', t => {
  const { file, put, run, manifest } = fixture(t);
  put('a');
  put('b');
  run([{ from: 'a', to: 'target' }, { from: 'b', to: 'next' }], ['--apply', '--force-copy'], { fail: true, hook });
  assert.equal(fs.readFileSync(file('a'), 'utf8'), 'abc');
  assert.equal(fs.readFileSync(file('target'), 'utf8'), expected);
  assert.ok(!fs.existsSync(file('next')));
  assert.equal(JSON.parse(fs.readFileSync(manifest)).entries[0].status, 'failed');
});

test('大量去重從盤點到還原，略過未指定組並拒絕受保護報價或同組重選', t => {
  const { tmp, root, put, file, run, manifest } = fixture(t);
  const inventory = path.join(tmp, 'inventory.json');
  const choices = path.join(tmp, 'keepers.json');
  const out = path.join(tmp, 'batch.json');
  function cli(name, args, status = 0) {
    const proc = spawnSync(process.execPath, [path.join(path.dirname(script), name), ...args], { encoding: 'utf8' });
    assert.equal(proc.status, status, proc.stderr);
  }
  const keep = '參考/樣本.pdf';
  put(keep);
  for (let i = 1; i <= 120; i++) put('參考/樣本 (' + i + ').pdf');
  put('報價.xlsx', 'price');
  put('報價 副本.xlsx', 'price');
  put('文件.docx', 'notes');
  put('文件 (1).docx', 'notes');
  cli('scan.mjs', [root, '--project', '--out', inventory]);
  const generate = (keepers, status) => {
    fs.writeFileSync(choices, JSON.stringify(keepers));
    cli('dedupe-plan.mjs', [inventory, choices, out], status);
  };
  generate(['報價.xlsx'], 1);
  generate([keep, '參考/樣本 (1).pdf'], 1);
  generate([keep], 0);
  generate([keep], 1);
  const { moves } = JSON.parse(fs.readFileSync(out));
  assert.equal(moves.length, 120);
  run(moves);
  run(moves, ['--apply']);
  assert.equal(fs.readdirSync(file('參考')).length, 1);
  assert.ok(fs.existsSync(file(keep)) && fs.existsSync(file('文件 (1).docx')));
  assert.equal(JSON.parse(fs.readFileSync(manifest)).entries.length, 120);
  run(null, ['--apply']);
  assert.equal(fs.readdirSync(file('參考')).length, 121);
});

test('同磁碟檔案遇到臨時同名檔時不覆寫', t => {
  const { put, file, run } = fixture(t);
  put('old');
  const hook = "for(const key of ['renameSync','linkSync']) {const fn=fs[key];fs[key]=(s,d)=>{if(d.endsWith('target'))fs.writeFileSync(d,'NEW');fn(s,d)}}";
  run([{ from: 'old', to: 'target' }], ['--apply'], { fail: true, hook });
  assert.equal(fs.readFileSync(file('old'), 'utf8'), 'abc');
  assert.equal(fs.readFileSync(file('target'), 'utf8'), 'NEW');
});

test('跨碟驗證目的檔時另一程式修改來源，保留兩端', t => {
  const { put, file, run } = fixture(t);
  put('old');
  const hook = "let n=0;const open=fs.openSync;fs.openSync=(p,...args)=>{if(typeof p==='string'&&p.endsWith('target')&&args[0]==='r'&&++n===2)fs.writeFileSync(p.slice(0,-6)+'old','NEW');return open(p,...args)}";
  assert.match(run([{ from: 'old', to: 'target' }], ['--apply', '--force-copy'], { fail: true, hook }), /變動/);
  assert.equal(fs.readFileSync(file('old'), 'utf8'), 'NEW');
  assert.equal(fs.readFileSync(file('target'), 'utf8'), 'abc');
});

test('隔離後若檔案已被替換，還原預演與執行都停止', t => {
  const { put, run, file } = fixture(t);
  put(dup.from);
  put(dup.duplicateOf);
  run([dup], ['--apply']);
  put(dup.to, 'NEW');
  for (const args of [[], ['--apply']]) assert.match(run(null, args, { fail: true }), /還原來源/);
  assert.ok(!fs.existsSync(file(dup.from)));
});

test('主本與副本有相同檔案身分時拒絕（模擬不同別名）', t => {
  const { put, run, file } = fixture(t);
  put(dup.from);
  put(dup.duplicateOf);
  const hook = "const stat=fs.lstatSync;fs.lstatSync=(p,o)=>{const st=stat(p,o);if(o?.bigint && st.isFile()) st.ino=1n;return st}";
  assert.match(run([dup], ['--apply'], { fail: true, hook }), /相同檔案/);
  assert.ok(fs.existsSync(file(dup.from)));
});

test('禁止把文件放入程式專案，整個專案則能搬移及還原', t => {
  const { put, run, file } = fixture(t);
  put('repo/.git/config');
  put('repo/docs/範例.md');
  put('會議.docx');
  const into = [{ from: '會議.docx', to: 'repo/new/會議.docx' }];
  assert.match(run(into, ['--apply'], { fail: true }), /程式專案/);
  run([{ from: 'repo', to: '原始碼/repo' }], ['--apply', '--hash']);
  assert.ok(fs.existsSync(file('原始碼/repo/.git/config')));
  run(null, ['--apply']);
  assert.ok(fs.existsSync(file('repo/docs/範例.md')));
});
