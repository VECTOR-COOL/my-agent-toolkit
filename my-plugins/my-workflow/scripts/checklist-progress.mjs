#!/usr/bin/env node
/**
 * 由計畫或執行文件的 checklist 算進度（唯讀，零依賴）。
 *
 * 有標題含「Checklist」的章節就只算那一節，沒有就算整份檔案。擱置的項目另外計數。
 *
 * 用法：node my-plugins/my-workflow/scripts/checklist-progress.mjs <檔> [--strict] [--help]
 * 結束碼：0 已報告；1 讀不到檔，或 --strict 時有問題；2 參數錯誤
 */

import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const USAGE = `用法: node my-plugins/my-workflow/scripts/checklist-progress.mjs <檔> [--strict]

輸出完成數與總數（擱置項另計）、勾了但沒寫證據的項、擱置項是否都在最下方。
證據指勾選項內的日期（YYYY-MM-DD）加上日期後面的說明、commit 或指令結果。

  --strict  有沒寫證據的項、擱置沒放最下方或沒有 checklist 時回 1

結束碼 0 已報告、1 讀不到檔或 --strict 有問題、2 參數錯誤。`;

// 擱置的標記：標題或整行粗體以「擱置」開頭（前面可有編號）
const DEFERRED = /^(?:[0-9一二三四五六七八九十]+[.、)）]\s*)?擱置/;

function hasEvidence(text) {
  return [...text.matchAll(/20\d{2}-\d{2}-\d{2}/g)].some(
    (m) => text.slice(m.index + m[0].length).replace(/[\s\p{P}\p{S}]/gu, '').length >= 2,
  );
}

/** 回傳 { done, total, deferred, noEvidence: [{line, label}], misplaced: [{line, reason}] } */
export function analyze(markdown) {
  const lines = markdown.replace(/^\uFEFF/, '').split(/\r?\n/);
  const items = [];
  const headings = [];
  let fence;
  // 目前所在的各層標記；粗體行當成第 7 層
  let stack = [];
  let item;

  lines.forEach((raw, i) => {
    const line = i + 1;
    const mark = raw.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (mark && mark[1].startsWith(fence)) fence = undefined;
      return;
    }
    if (mark) {
      fence = mark[1];
      item = undefined;
      return;
    }

    const heading = raw.match(/^(#{1,6})\s+(.*)$/);
    const bold = raw.match(/^\*\*(.+?)\*\*\s*$/);
    if (heading || bold) {
      const level = heading ? heading[1].length : 7;
      const title = (heading ? heading[2] : bold[1]).replace(/^\*\*/, '').trim();
      stack = stack.filter((s) => s.level < level);
      stack.push({ level, deferred: DEFERRED.test(title), checklist: heading !== null && /checklist/i.test(title) });
      if (heading) headings.push({ line, level, deferred: stack.some((s) => s.deferred) });
      item = undefined;
      return;
    }

    const check = raw.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (check) {
      item = {
        line,
        done: check[1] !== ' ',
        text: check[2],
        deferred: stack.some((s) => s.deferred) || /^[（(【]?擱置/.test(check[2]),
        checklist: stack.some((s) => s.checklist),
      };
      items.push(item);
      return;
    }
    // 縮排的續行算同一項
    if (item && /^\s+\S/.test(raw) && !/^\s*[-*+]\s/.test(raw)) item.text += ` ${raw.trim()}`;
    else if (raw.trim() !== '') item = undefined;
  });

  const scoped = items.some((x) => x.checklist) ? items.filter((x) => x.checklist) : items;
  const active = scoped.filter((x) => !x.deferred);

  const misplaced = [];
  const firstDeferred = scoped.find((x) => x.deferred);
  if (firstDeferred) {
    for (const x of active.filter((a) => a.line > firstDeferred.line)) {
      misplaced.push({ line: x.line, reason: '排在擱置項之後' });
    }
  }
  // 大章節層級（## 以上）的擱置一節，後面不該再有同級或更高的章節
  const top = headings.find((h) => h.deferred && h.level <= 2);
  if (top) {
    const next = headings.find((h) => h.line > top.line && h.level <= top.level && !h.deferred);
    if (next) misplaced.push({ line: next.line, reason: '擱置章節之後還有其他章節' });
  }

  return {
    done: active.filter((x) => x.done).length,
    total: active.length,
    deferred: scoped.length - active.length,
    noEvidence: active
      .filter((x) => x.done && !hasEvidence(x.text))
      .map((x) => ({ line: x.line, label: [...x.text].slice(0, 40).join('') })),
    misplaced,
  };
}

export function report({ done, total, deferred, noEvidence, misplaced }) {
  return [
    `完成 ${done}／${total}`,
    `擱置 ${deferred} 項（不計入總數）`,
    `勾了但沒寫證據：${noEvidence.length} 項`,
    ...noEvidence.map((x) => `  第 ${x.line} 行 ${x.label}`),
    misplaced.length === 0 ? '擱置項位置：都在最下方' : '擱置項位置：沒有都在最下方',
    ...misplaced.map((x) => `  第 ${x.line} 行 ${x.reason}`),
  ].join('\n');
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  const strict = argv.includes('--strict');
  const rest = argv.filter((a) => a !== '--strict');
  if (rest.length !== 1 || rest[0].startsWith('-')) {
    console.error(USAGE);
    return 2;
  }
  let text;
  try {
    text = readFileSync(rest[0], 'utf8');
  } catch (error) {
    console.error(`[ERROR] ${error.message}`);
    return 1;
  }
  const result = analyze(text);
  console.log(report(result));
  const problems = result.noEvidence.length + result.misplaced.length;
  return strict && (problems > 0 || result.total + result.deferred === 0) ? 1 : 0;
}

function isEntryPoint() {
  try {
    return realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2));
