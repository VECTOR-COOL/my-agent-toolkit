#!/usr/bin/env node
/**
 * 由對話紀錄（JSONL）算 my-workflow 的用量統計（唯讀，零依賴）。
 *
 * 只輸出數字：不輸出對話內容、路徑、檔名或專案名稱。
 * 對話紀錄格式是 Claude Code 的內部格式，沒有公開規格、改版可能變動；讀不懂的檔略過並計數。
 *
 * 用法：node my-plugins/my-workflow/scripts/usage-stats.mjs <對話紀錄目錄> [--help]
 * 結束碼：0 已輸出；1 目錄讀不到；2 參數錯誤
 */

import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 要和 inject-rules.mjs 的前言開頭一致（測試會核對） */
export const MARKER = 'my-workflow plugin 已在對話開始載入';

const USAGE = `用法: node my-plugins/my-workflow/scripts/usage-stats.mjs <對話紀錄目錄>

遞迴讀目錄內的 .jsonl（一檔一個對話，子代理的紀錄不算），輸出：
對話數、每個對話的注入字元數、注入被截成預覽的次數、
有 Git 動作的對話中讀過 rules/git.md 的比例。

結束碼 0 已輸出、1 目錄讀不到、2 參數錯誤。`;

// 會改動版本庫的 git 子命令；status、log、diff 等唯讀查詢不算
const GIT_ACTION = /(?:^|[;&|({\n]\s*)git(?:\s+(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|--no-pager))*\s+(?:(?:commit|push|pull|merge|rebase|cherry-pick|revert|reset|checkout|switch)(?![\w-])|stash(?![\w-])(?!\s+(?:list|show))|branch\s+(?:-[dDmMcCf](?![\w-])|--delete(?![\w-])|[^-\s;&|<>][^\s;&|]*)|tag\s+(?:-[adsfm](?![\w-])|--delete(?![\w-])|[^-\s;&|<>][^\s;&|]*))/;
const PLUGIN_GIT_RULE = /(?:^|\/)my-workflow\/(?:[^\s"']*\/)?rules\/git\.md(?![\w.])/;
const SHELL_READ = /(?:^|[;&|\n]\s*)(?:cat|head|tail|sed|type|Get-Content)\s[^;&|\n]*/g;

const normalize = (path) => String(path).replaceAll('\\', '/');

function toolUses(record) {
  const content = record.message?.content;
  return record.type === 'assistant' && Array.isArray(content) ? content.filter((c) => c?.type === 'tool_use') : [];
}

/** SessionStart 注入給模型的 my-workflow 文字（紀錄的是模型實際收到的內容） */
function injections(record) {
  const a = record.attachment;
  if (record.type !== 'attachment' || a?.type !== 'hook_additional_context') return [];
  if (a.hookEvent !== 'SessionStart' && !String(a.hookName ?? '').startsWith('SessionStart')) return [];
  return [a.content].flat().filter((s) => typeof s === 'string' && s.includes(MARKER));
}

/** 一個檔的統計；讀不出任何 user 或 assistant 訊息回 undefined */
export function analyzeTranscript(text) {
  const result = { injected: undefined, truncated: 0, git: false, readRule: false, badLines: 0 };
  let messages = 0;
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      result.badLines += 1;
      continue;
    }
    if (!record || typeof record !== 'object' || record.isSidechain === true) continue;
    if (record.type === 'user' || record.type === 'assistant') messages += 1;

    for (const context of injections(record)) {
      result.injected ??= [...context].length;
      if (context.includes('<persisted-output>')) result.truncated += 1;
    }
    for (const { name, input } of toolUses(record)) {
      if (name === 'Read' && typeof input?.file_path === 'string') {
        if (PLUGIN_GIT_RULE.test(normalize(input.file_path))) result.readRule = true;
      } else if ((name === 'Bash' || name === 'PowerShell') && typeof input?.command === 'string') {
        if (GIT_ACTION.test(input.command)) result.git = true;
        const reads = input.command.match(SHELL_READ) ?? [];
        if (reads.some((r) => normalize(r).split(/[\s"']+/).some((word) => PLUGIN_GIT_RULE.test(word)))) result.readRule = true;
      }
    }
  }
  return messages > 0 ? result : undefined;
}

function transcripts(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      if (entry.isDirectory()) {
        if (entry.name === 'subagents') return [];
        try {
          return transcripts(join(dir, entry.name));
        } catch {
          return [{ unreadable: true }];
        }
      }
      return entry.isFile() && entry.name.endsWith('.jsonl') && !entry.name.startsWith('agent-') ? [{ path: join(dir, entry.name) }] : [];
    });
}

export function collect(dir) {
  const stats = { conversations: 0, skipped: 0, badLines: 0, injected: [], noInjection: 0, truncated: 0, gitConversations: 0, gitWithRule: 0 };
  for (const { path, unreadable } of transcripts(dir)) {
    let one;
    if (!unreadable) {
      try {
        one = analyzeTranscript(readFileSync(path, 'utf8'));
      } catch {
        one = undefined;
      }
    }
    if (!one) {
      stats.skipped += 1;
      continue;
    }
    stats.conversations += 1;
    stats.badLines += one.badLines;
    stats.truncated += one.truncated;
    if (one.injected === undefined) stats.noInjection += 1;
    else stats.injected.push(one.injected);
    if (one.git) {
      stats.gitConversations += 1;
      if (one.readRule) stats.gitWithRule += 1;
    }
  }
  return stats;
}

export function report(s) {
  const sorted = [...s.injected].sort((a, b) => a - b);
  const median = sorted.length % 2
    ? sorted[(sorted.length - 1) / 2]
    : Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
  return [
    `對話數：${s.conversations}`,
    `讀不懂而略過的檔：${s.skipped}`,
    `讀不懂而略過的行：${s.badLines}`,
    `沒有 my-workflow 注入紀錄的對話：${s.noInjection}`,
    sorted.length > 0 ? `注入字元數（最小／中位／最大）：${sorted[0]}／${median}／${sorted.at(-1)}` : '注入字元數：沒有資料',
    ...s.injected.map((n, i) => `  對話 ${i + 1}：${n}`),
    `注入被截成預覽：${s.truncated} 次`,
    s.gitConversations > 0
      ? `有 Git 動作的對話讀過 rules/git.md：${s.gitWithRule}／${s.gitConversations}（${Math.round((s.gitWithRule / s.gitConversations) * 100)}%）`
      : '有 Git 動作的對話讀過 rules/git.md：沒有 Git 動作的對話',
  ].join('\n');
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  if (argv.length !== 1 || argv[0].startsWith('-')) {
    console.error(USAGE);
    return 2;
  }
  let stats;
  try {
    stats = collect(argv[0]);
  } catch (error) {
    // 錯誤訊息不帶路徑
    console.error(`[ERROR] 讀不到指定的目錄（${error.code ?? '未知錯誤'}）`);
    return 1;
  }
  console.log(report(stats));
  return 0;
}

function isEntryPoint() {
  try {
    return realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2));
