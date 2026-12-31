import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildContext } from './inject-rules.mjs';
import { MARKER, analyzeTranscript, collect } from './usage-stats.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, 'usage-stats.mjs');

const temps = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

// 以下都是自製的匿名範例
const jsonl = (...records) => `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
const user = { type: 'user', message: { role: 'user', content: 'SECRET-CONTENT' } };
const hook = (content, extra = {}) => ({
  type: 'attachment',
  attachment: { type: 'hook_additional_context', hookName: 'SessionStart:startup', hookEvent: 'SessionStart', content: [content], ...extra },
});
const tool = (name, input, extra = {}) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name, input }] }, ...extra });
const bash = (command) => tool('Bash', { command });
const full = `${MARKER}，內容`;
const preview = `<persisted-output>\nOutput too large\n${MARKER}`;

function directory(files) {
  const root = mkdtempSync(join(tmpdir(), 'SECRET-PROJECT-'));
  temps.push(root);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('識別字串和注入前言一致', () => {
  assert.ok(buildContext(resolve(here, '..')).startsWith(MARKER));
});

test('注入字元數取第一次，截成預覽的逐次計數，其他 plugin 不算', () => {
  const one = analyzeTranscript(jsonl(user, hook('別的 plugin'), hook(full), hook(preview)));
  assert.equal(one.injected, [...full].length);
  assert.equal(one.truncated, 1);
  assert.equal(analyzeTranscript(jsonl(user, hook(full, { hookEvent: 'PostToolUse', hookName: 'PostToolUse:Read' }))).injected, undefined);
});

test('會改版本庫的 git 指令才算 Git 動作', () => {
  const git = (command) => analyzeTranscript(jsonl(bash(command))).git;
  for (const command of ['git commit -m x', 'cd a && git push', 'git -C "a b" merge dev', 'git branch -d x', 'git branch new', 'git tag v1', 'git stash']) {
    assert.equal(git(command), true, command);
  }
  for (const command of ['git status', 'git log --oneline', 'git branch --show-current', 'git tag -l', 'git stash list', 'git merge-base a b', 'echo "git push"']) {
    assert.equal(git(command), false, command);
  }
});

test('讀過 plugin 的 rules/git.md 才算，專案自己的不算', () => {
  const read = (record) => analyzeTranscript(jsonl(record)).readRule;
  assert.equal(read(tool('Read', { file_path: 'C:\\x\\my-workflow\\abc123\\rules\\git.md' })), true);
  assert.equal(read(bash('cat my-plugins/my-workflow/rules/git.md')), true);
  assert.equal(read(tool('Read', { file_path: '/p/.agents/rules/git.md' })), false);
  assert.equal(read(tool('Read', { file_path: '/p/my-workflow/rules/github.md' })), false);
  assert.equal(read(bash('git add my-workflow/rules/git.md')), false);
});

test('子代理訊息不算', () => {
  const one = analyzeTranscript(jsonl(user, tool('Bash', { command: 'git push' }, { isSidechain: true })));
  assert.equal(one.git, false);
});

test('彙總、略過讀不懂的檔與子代理紀錄', () => {
  const rule = tool('Read', { file_path: '/x/my-workflow/rules/git.md' });
  const root = directory({
    'p/a.jsonl': jsonl(user, hook(full), rule, bash('git commit -m x')),
    'p/b.jsonl': `${jsonl(user, hook(preview), bash('git push'))}{壞掉的行\n`,
    'p/c.jsonl': jsonl(user),
    'p/d.jsonl': '這不是 JSON\n',
    'p/e.jsonl': jsonl({ type: 'summary' }),
    'p/agent-1.jsonl': jsonl(user),
    'p/a/subagents/x.jsonl': jsonl(user),
    'p/note.txt': 'x',
  });
  assert.deepEqual(collect(root), {
    conversations: 3,
    skipped: 2,
    badLines: 1,
    injected: [[...full].length, [...preview].length],
    noInjection: 1,
    truncated: 1,
    gitConversations: 2,
    gitWithRule: 1,
  });

  const result = run(root);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /對話數：3/);
  assert.match(result.stdout, /被截成預覽：1 次/);
  assert.match(result.stdout, /1／2（50%）/);
  assert.doesNotMatch(result.stdout, /SECRET|jsonl|p\/a/);
});

test('空目錄照樣輸出', () => {
  const result = run(directory({}));
  assert.equal(result.status, 0);
  assert.match(result.stdout, /對話數：0/);
});

test('一定要給目錄；讀不到回 1 且不印路徑；--help 回 0', () => {
  assert.equal(run().status, 2);
  assert.equal(run('--x').status, 2);
  const missing = run(join(tmpdir(), 'SECRET-missing-dir'));
  assert.equal(missing.status, 1);
  assert.doesNotMatch(missing.stderr, /SECRET/);
  assert.equal(run('--help').status, 0);
});
