import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { FAIL_LIMIT, WARN_LIMIT, buildContext, checkLength } from './inject-rules.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, 'inject-rules.mjs');
const GLOBAL = 'skills/my-workflow/references/global.md';

const temps = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** 只有 scripts/inject-rules.mjs 與（可省略的）global.md 的假 plugin 根目錄 */
function fixture(global) {
  const root = mkdtempSync(join(tmpdir(), 'inject-rules-'));
  temps.push(root);
  mkdirSync(join(root, 'scripts'));
  copyFileSync(SCRIPT, join(root, 'scripts', 'inject-rules.mjs'));
  if (global !== undefined) {
    mkdirSync(dirname(join(root, GLOBAL)), { recursive: true });
    writeFileSync(join(root, GLOBAL), global);
  }
  return root;
}

function runScript(path) {
  return spawnSync(process.execPath, [path], { encoding: 'utf8' });
}

function contextOf(stdout) {
  const { hookSpecificOutput } = JSON.parse(stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'SessionStart');
  return hookSpecificOutput.additionalContext;
}

test('門檻是 4,000 警告、8,000 失敗', () => {
  assert.equal(WARN_LIMIT, 4000);
  assert.equal(FAIL_LIMIT, 8000);
  assert.equal(checkLength('x'.repeat(4000)).level, 'ok');
  assert.equal(checkLength('x'.repeat(4001)).level, 'warn');
});

test('剛好 8,000 字元通過', () => {
  assert.equal(checkLength('x'.repeat(8000)).level, 'warn');
});

test('8,001 字元失敗', () => {
  assert.equal(checkLength('x'.repeat(8001)).level, 'fail');
});

test('字元數按碼位算，不是 UTF-16 長度或位元組', () => {
  assert.equal(checkLength('𠮷'.repeat(8000)).length, 8000);
});

test('注入只有前言加 global.md，換行統一成 LF', () => {
  const root = fixture('# 全域規則\r\n\r\n底線\r\n');
  const [preface, ...rest] = buildContext(root).split('\n\n');
  assert.match(preface, /^my-workflow plugin 已在對話開始載入/);
  assert.ok(preface.includes(`plugin 根目錄：${root}`));
  assert.equal(rest.join('\n\n'), '# 全域規則\n\n底線\n');
});

test('實際輸出是合法 JSON，全文是 global.md 且在目標以內', () => {
  const result = runScript(SCRIPT);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const context = contextOf(result.stdout);
  const global = readFileSync(resolve(here, '..', GLOBAL), 'utf8').replaceAll('\r\n', '\n');
  assert.ok(context.endsWith(`\n\n${global}`));
  assert.ok(checkLength(context).length <= WARN_LIMIT, checkLength(context).message);
});

test('超過上限時 hook 照常輸出全文，只在 stderr 提示', () => {
  const root = fixture('x'.repeat(9000));
  const result = runScript(join(root, 'scripts', 'inject-rules.mjs'));
  assert.equal(result.status, 0);
  assert.match(result.stderr, /超過上限 8000/);
  assert.ok(contextOf(result.stdout).endsWith('x'.repeat(9000)));
});

test('讀不到 global.md 回非零，不輸出 JSON', () => {
  const root = fixture();
  const result = runScript(join(root, 'scripts', 'inject-rules.mjs'));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /\[ERROR\]/);
});
