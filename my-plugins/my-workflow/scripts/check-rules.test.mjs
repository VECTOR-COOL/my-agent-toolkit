import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { MAP, parseRuleMap, readDescription, run } from './check-rules.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-rules.mjs');

const INDEX = `version: 1.0.0

skills:
  - file: skills/demo/SKILL.md
    when: 示範時
    keywords: [demo]

rules:
  - file: rules/git.md
    when: commit、push
    keywords: [pull]
`;

const MAP_TEXT = `# 去處表與附日期規則對照表

## 一、去處表

| 原行號 | 內容 |
|--------|------|
| 1 | \`不是規則\` |

## 四、附日期規則對照表

說明文字。

| 編號 | 日期 | 關鍵句 | 搬移前位置 | 全文位置 | 狀態 |
|------|------|--------|------------|----------|------|
| R1 | 2026-01-01、2026-01-02 | \`先測試\`、\`再提交\` | \`old.md:1\` | \`rules/git.md\` | 已在 |

### 非規則的日期

| 種類 | 位置 |
|------|------|
| 範例 | \`x.md:1\`（2020-01-01） |
`;

const FILES = {
  'skills/my-workflow/references/index.yaml': INDEX,
  'rules/git.md': '# Git\n\n先測試，再提交（2026-01-01、2026-01-02）。見 [demo](../skills/demo/SKILL.md#x)。\n',
  'skills/demo/SKILL.md': '---\nname: demo\ndescription: 示範用\n---\n\n照 [`rules/git.md`](../../rules/git.md) 與 `rules/git.md`。\n',
  [MAP]: MAP_TEXT,
};

const temps = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** changes 的值是新內容，null 代表不建立該檔 */
function fixture(changes = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-rules-'));
  temps.push(root);
  for (const [rel, text] of Object.entries({ ...FILES, ...changes })) {
    if (text === null) continue;
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

function failsWith(changes, pattern) {
  const result = run(fixture(changes));
  assert.equal(result.ok, false, result.messages.join('\n'));
  assert.match(result.messages.join('\n'), pattern);
  return result;
}

const skill = (description, body = '') => `---\nname: demo\ndescription: ${description}\n---\n${body}`;

test('完整範例通過', () => {
  const result = run(fixture());
  assert.equal(result.ok, true, result.messages.join('\n'));
  assert.equal(result.messages.length, 4);
});

test('刪掉一條附日期規則會失敗', () => {
  failsWith({ 'rules/git.md': '# Git\n\n先測試（2026-01-01、2026-01-02）。\n' }, /R1：rules\/git\.md 找不到「再提交」/);
});

test('規則的日期不見會失敗', () => {
  failsWith({ 'rules/git.md': '# Git\n\n先測試，再提交（2026-01-01）。\n' }, /找不到「2026-01-02」/);
});

test('對照表缺關鍵句、全文位置不只一個、整張表不見都會失敗', () => {
  failsWith({ [MAP]: MAP_TEXT.replace('`先測試`、`再提交`', '寫入時填') }, /R1：還沒填關鍵句/);
  failsWith({ [MAP]: MAP_TEXT.replace('`rules/git.md` | 已在', '`rules/git.md`、`rules/x.md` | 已在') }, /剛好一個檔，現在 2 個/);
  failsWith({ [MAP]: null }, /找不到對照表/);
  failsWith({ [MAP]: '# 空的\n' }, /找不到「附日期規則對照表」/);
});

test('只讀附日期規則那張表', () => {
  assert.deepEqual(parseRuleMap(MAP_TEXT).map((r) => r.id), ['R1']);
});

test('加一個沒登記的規則檔會失敗', () => {
  failsWith({ 'rules/extra.md': '# 多的\n' }, /rules\/extra\.md 沒有在 index\.yaml 登記/);
});

test('登記的檔不存在會失敗', () => {
  failsWith({ 'skills/my-workflow/references/index.yaml': INDEX.replace('skills/demo/SKILL.md', 'skills/gone/SKILL.md') }, /登記的檔不存在：skills\/gone\/SKILL\.md/);
});

test('斷掉的相對連結會失敗', () => {
  failsWith({ 'skills/demo/SKILL.md': skill('示範', '\n[壞的](references/nope.md)\n') }, /skills\/demo\/SKILL\.md:6 連結指不到檔：references\/nope\.md/);
});

test('指到不存在規則檔的文字引用會失敗', () => {
  failsWith({ 'skills/demo/SKILL.md': skill('示範', '\n照 `rules/nope.md` 做。\n') }, /引用的規則檔不存在：rules\/nope\.md/);
});

test('範本、程式碼區塊、外部網址、使用者專案路徑不算斷連結', () => {
  const body = [
    '',
    '[外部](https://example.com/a.md) [錨點](#a) [佔位](out/<名>.png)',
    '```markdown',
    '[範例](missing.md)',
    '```',
    '行內 `[範例](missing.md)`；專案的 `.agents/rules/testing.md`、`.cursor/rules/a.mdc`、`rules/<名>.md`、`rules/*.md`。',
    '',
  ].join('\n');
  const result = run(fixture({
    'skills/demo/SKILL.md': skill('示範', body),
    'skills/demo/templates/AGENTS.md': '[筆記](docs/NOTE.md) `rules/docs-layout.md`\n',
  }));
  assert.equal(result.ok, true, result.messages.join('\n'));
});

test('skill 自己的 rules/ 可以用相對於 skill 的寫法', () => {
  const result = run(fixture({
    'skills/demo/rules/memory.md': '# m\n',
    'skills/demo/references/a.md': '見 `rules/memory.md`。\n',
  }));
  assert.equal(result.ok, true, result.messages.join('\n'));
});

test('description 單一上限 300：剛好通過、多一字失敗', () => {
  assert.equal(run(fixture({ 'skills/demo/SKILL.md': skill('字'.repeat(300)) })).ok, true);
  failsWith({ 'skills/demo/SKILL.md': skill('字'.repeat(301)) }, /301 字元，上限 300/);
});

test('description 合計上限 2,400', () => {
  const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`skills/s${i}/SKILL.md`, skill('𠮷'.repeat(300))]));
  failsWith(many, /合計 2703 字元，上限 2400/);
});

test('沒有 description 會失敗', () => {
  failsWith({ 'skills/demo/SKILL.md': '---\nname: demo\n---\n' }, /讀不到 description/);
});

test('description 支援引號與區塊寫法', () => {
  assert.equal(readDescription('---\ndescription: "a \\"b\\""\n---\n'), 'a "b"');
  assert.equal(readDescription('---\r\ndescription: >-\r\n  一\r\n  二\r\nname: x\r\n---\r\n'), '一 二');
  assert.equal(readDescription('沒有 frontmatter'), undefined);
});

test('--help 回 0，未知選項回 2', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--write'], { encoding: 'utf8' }).status, 2);
});
