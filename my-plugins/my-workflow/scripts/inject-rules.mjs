#!/usr/bin/env node
/**
 * SessionStart hook：注入一句前言加入口 global.md（唯讀，零依賴）。
 *
 * 超過上限只在 stderr 提示、照常輸出；擋下來的是 check-release.mjs 與測試。
 */

import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WARN_LIMIT = 4000;
// 平台上限是單一 hook 字串 10,000 字元，超過只剩前 2,000 字元預覽
export const FAIL_LIMIT = 8000;

const GLOBAL = 'skills/my-workflow/references/global.md';

export function buildContext(root) {
  const rules = readFileSync(join(root, GLOBAL), 'utf8').replaceAll('\r\n', '\n');
  const preface = `my-workflow plugin 已在對話開始載入，以下是全域規則，適用於本次對話的每個任務。plugin 根目錄：${root}（短表的路徑相對於此目錄）。`;
  return `${preface}\n\n${rules}`;
}

/** 以字元（碼位）計長度；level 是 ok、warn 或 fail */
export function checkLength(context) {
  const length = [...context].length;
  if (length > FAIL_LIMIT) return { length, level: 'fail', message: `開場注入 ${length} 字元，超過上限 ${FAIL_LIMIT}` };
  if (length > WARN_LIMIT) return { length, level: 'warn', message: `開場注入 ${length} 字元，超過目標 ${WARN_LIMIT}` };
  return { length, level: 'ok', message: `開場注入 ${length} 字元（目標 ${WARN_LIMIT} 以內）` };
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(
      'Usage: node scripts/inject-rules.mjs\n\n' +
        `Print SessionStart additionalContext JSON: a one-line preface plus ${GLOBAL}. Read-only.\n` +
        `Over ${WARN_LIMIT} characters it still prints and only notes it on stderr.`,
    );
    return 0;
  }

  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  let context;
  try {
    context = buildContext(root);
  } catch (error) {
    console.error(`[ERROR] ${error.message}`);
    return 1;
  }

  const { level, message } = checkLength(context);
  if (level !== 'ok') console.error(`[my-workflow] ${message}`);
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } }));
  return 0;
}

/** 經由 symlink 或大小寫不同的路徑執行也要認得，否則 hook 會什麼都不輸出 */
function isEntryPoint() {
  try {
    return realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2));
