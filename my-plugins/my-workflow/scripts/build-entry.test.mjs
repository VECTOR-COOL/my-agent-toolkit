import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { END, START, parseIndex, run } from './build-entry.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const INDEX = 'skills/my-workflow/references/index.yaml';
const GLOBAL = 'skills/my-workflow/references/global.md';

const INDEX_TEXT = `# 註解
version: 1.0.0

skills:
  - file: skills/demo/SKILL.md
    when: 示範時
    keywords: [demo]

rules:
  - file: rules/git.md
    when: commit、push、分支
    keywords: [pull, force push]
  - file: rules/tools.md
    when: 用外部服務
    keywords: [.mjs, /subtask]
`;
const GLOBAL_TEXT = `# 底線\n\n前文\n\n${START}\n${END}\n\n後文\n`;

const temps = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function fixture({ index = INDEX_TEXT, global = GLOBAL_TEXT } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'build-entry-'));
  temps.push(root);
  const files = {
    [INDEX]: index,
    [GLOBAL]: global,
    'skills/demo/SKILL.md': 'demo',
    'rules/git.md': 'git',
    'rules/tools.md': 'tools',
  };
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}

const readGlobal = (root) => readFileSync(join(root, GLOBAL), 'utf8');

test('寫入後檢查一致，標記外的內容不動，再寫一次不變', () => {
  const root = fixture();
  assert.equal(run(root, { write: true }).ok, true);
  const written = readGlobal(root);
  assert.equal(written, GLOBAL_TEXT.replace(`${START}\n`, `${START}\n| 要做的事 | 讀 |\n|------|------|\n| commit、push、分支 | \`rules/git.md\` |\n| 用外部服務 | \`rules/tools.md\` |\n`));
  assert.equal(run(root).ok, true);
  assert.equal(run(root, { write: true }).ok, true);
  assert.equal(readGlobal(root), written);
});

test('CRLF 的 global.md 寫入後仍是 CRLF', () => {
  const root = fixture({ global: GLOBAL_TEXT.replaceAll('\n', '\r\n') });
  assert.equal(run(root, { write: true }).ok, true);
  assert.doesNotMatch(readGlobal(root), /(?<!\r)\n/);
  assert.equal(run(root).ok, true);
});

test('表格被手改後失敗並列出差異，檢查模式不改檔', () => {
  const root = fixture();
  run(root, { write: true });
  const edited = readGlobal(root).replace('用外部服務', '手改過');
  writeFileSync(join(root, GLOBAL), edited);
  const result = run(root);
  assert.equal(result.ok, false);
  assert.match(result.messages.join('\n'), /缺少：\| 用外部服務/);
  assert.match(result.messages.join('\n'), /多出：\| 手改過/);
  assert.equal(readGlobal(root), edited);
});

test('沒有標記時檢查與 --write 都清楚報錯且不改檔', () => {
  for (const write of [false, true]) {
    const root = fixture({ global: '# 沒有標記\n' });
    const result = run(root, { write });
    assert.equal(result.ok, false);
    assert.match(result.messages.join('\n'), /還沒有 route-table 標記/);
    assert.equal(readGlobal(root), '# 沒有標記\n');
  }
});

test('標記不成對或順序顛倒失敗', () => {
  for (const [global, expected] of [
    [`${START}\n`, /不成對/],
    [`${END}\n${START}\n`, /順序顛倒/],
  ]) {
    const result = run(fixture({ global }), { write: true });
    assert.equal(result.ok, false);
    assert.match(result.messages.join('\n'), expected);
  }
});

test('條目多一個鍵失敗', () => {
  const index = INDEX_TEXT.replace('    when: 用外部服務\n', '    when: 用外部服務\n    name: tools\n');
  const result = run(fixture({ index }));
  assert.equal(result.ok, false);
  assert.match(result.messages.join('\n'), /不認得的鍵 name/);
});

test('file 不存在或跑出 plugin 根失敗', () => {
  for (const file of ['rules/missing.md', '../outside.md', 'rules']) {
    const result = run(fixture({ index: INDEX_TEXT.replace('rules/tools.md', file) }));
    assert.equal(result.ok, false);
    assert.match(result.messages.join('\n'), /file 指到的檔不存在/);
  }
});

test('固定子集以外的格式失敗', () => {
  const cases = [
    [INDEX_TEXT.replace('    keywords: [demo]\n', ''), /缺 keywords/],
    [INDEX_TEXT.replace('keywords: [demo]', 'keywords: demo'), /行內陣列/],
    [INDEX_TEXT.replace('keywords: [demo]', 'keywords: [demo, ]'), /空的或不支援/],
    [INDEX_TEXT.replace('when: 示範時', 'when: "示範時"'), /值不支援/],
    [INDEX_TEXT.replace('when: 示範時', 'when: 示範: 時'), /值不支援/],
    [INDEX_TEXT.replace('when: 示範時', 'when: |'), /值不支援/],
    [INDEX_TEXT.replace('    when: 示範時', '      when: 示範時'), /看不懂的格式/],
    [INDEX_TEXT.replace('rules:', 'other:'), /不認得的區塊/],
    [INDEX_TEXT.replace('version: 1.0.0\n', ''), /缺 version/],
    [INDEX_TEXT.replace('when: 用外部服務', `when: ${'長'.repeat(41)}`), /上限 40/],
    [INDEX_TEXT.replace('when: 用外部服務', 'when: a|b'), /不能含/],
  ];
  for (const [index, expected] of cases) assert.throws(() => parseIndex(index), expected);
  assert.doesNotThrow(() => parseIndex(INDEX_TEXT.replace('when: 用外部服務', `when: ${'長'.repeat(40)}`)));
});

test('實際的 index.yaml 解析得過，file 都存在', () => {
  const root = resolve(here, '..');
  const index = parseIndex(readFileSync(join(root, INDEX), 'utf8'));
  for (const { file } of [...index.skills, ...index.rules]) assert.doesNotThrow(() => readFileSync(join(root, file)), file);
});

test('命令列結束碼：--help 0、未知選項 2、不一致 1、--write 後 0', () => {
  const root = fixture();
  mkdirSync(join(root, 'scripts'));
  const script = join(root, 'scripts', 'build-entry.mjs');
  copyFileSync(join(here, 'build-entry.mjs'), script);
  const cli = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' }).status;
  assert.equal(cli('--help'), 0);
  assert.equal(cli('--nope'), 2);
  assert.equal(cli(), 1);
  assert.equal(cli('--write'), 0);
  assert.equal(cli(), 0);
});
