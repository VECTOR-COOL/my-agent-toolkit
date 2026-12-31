#!/usr/bin/env node
/**
 * 由 index.yaml 的 rules 區產生 global.md 的入口短表（零依賴）。
 *
 * 預設只檢查（唯讀）：
 *   1. index.yaml 符合固定子集：version 加 skills、rules 兩個區塊，每個條目只有 file、when、keywords
 *   2. 每筆 file 指到的檔存在
 *   3. global.md 兩個 route-table 標記之間的內容和產生的短表一致
 * --write 才把短表寫回 global.md（只改兩個標記之間）。
 *
 * 用法：node my-plugins/my-workflow/scripts/build-entry.mjs [--write] [--help]
 * 結束碼：0 通過；1 有錯或不一致；2 參數錯誤
 */

import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const START = '<!-- route-table:start -->';
export const END = '<!-- route-table:end -->';
export const WHEN_LIMIT = 40;

const INDEX = 'skills/my-workflow/references/index.yaml';
const GLOBAL = 'skills/my-workflow/references/global.md';
const BLOCKS = ['skills', 'rules'];
const KEYS = ['file', 'when', 'keywords'];

/** 不加引號的 YAML 純量：擋掉真正的 YAML 解析器會讀成別的東西的寫法 */
function isPlain(value) {
  return value !== ''
    && !/^["'[\]{}&*!|>%@`#,]/.test(value)
    && !/^[-?:](\s|$)/.test(value)
    && !/:(\s|$)|\s#|\t/.test(value);
}

export function parseIndex(text) {
  const index = { version: undefined, skills: [], rules: [] };
  const seen = new Set();
  let block;
  let entry;
  let line = 0;
  const fail = (message) => {
    throw new Error(`index.yaml 第 ${line} 行：${message}`);
  };

  for (const raw of text.split(/\r?\n/)) {
    line += 1;
    const current = raw.trimEnd();
    if (current === '' || /^\s*#/.test(current)) continue;

    let m;
    if ((m = current.match(/^version: (\S+)$/))) {
      if (index.version !== undefined) fail('version 重複');
      index.version = m[1];
      block = entry = undefined;
      continue;
    }
    if ((m = current.match(/^([A-Za-z_-]+):$/))) {
      if (!BLOCKS.includes(m[1])) fail(`不認得的區塊 ${m[1]}`);
      if (seen.has(m[1])) fail(`區塊 ${m[1]} 重複`);
      seen.add(m[1]);
      block = m[1];
      entry = undefined;
      continue;
    }
    m = current.match(/^( {2}- | {4})([A-Za-z_-]+): (.*)$/);
    if (!m) fail(`看不懂的格式：${current}`);
    const [, prefix, key, rest] = m;
    const value = rest.trim();
    if (!block) fail('條目要放在 skills 或 rules 區塊內');
    if (prefix.includes('-')) {
      entry = { line };
      index[block].push(entry);
    } else if (!entry) fail('條目要用「  - 」開頭');
    if (!KEYS.includes(key)) fail(`不認得的鍵 ${key}（只允許 ${KEYS.join('、')}）`);
    if (key in entry) fail(`鍵 ${key} 重複`);

    if (key === 'keywords') {
      const list = value.match(/^\[(.*)\]$/);
      if (!list) fail('keywords 要寫成行內陣列 [a, b]');
      const items = list[1].split(',').map((item) => item.trim());
      if (!items.every((item) => isPlain(item) && !/[[\]{}"']/.test(item))) fail('keywords 有空的或不支援的項目');
      entry.keywords = items;
    } else {
      if (!isPlain(value)) fail(`${key} 的值不支援（要是不加引號的單行文字，不含「: 」「 #」）`);
      entry[key] = value;
    }
  }

  line = 0;
  if (index.version === undefined) throw new Error('index.yaml 缺 version');
  for (const name of BLOCKS) {
    if (index[name].length === 0) throw new Error(`index.yaml 缺 ${name} 區塊或區塊是空的`);
    for (const item of index[name]) {
      const missing = KEYS.filter((key) => !(key in item));
      if (missing.length > 0) throw new Error(`index.yaml 第 ${item.line} 行的條目缺 ${missing.join('、')}`);
    }
  }
  for (const item of index.rules) {
    const length = [...item.when].length;
    if (length > WHEN_LIMIT) throw new Error(`index.yaml 第 ${item.line} 行的條目：when 有 ${length} 字元，上限 ${WHEN_LIMIT}`);
    if (item.when.includes('|')) throw new Error(`index.yaml 第 ${item.line} 行的條目：when 不能含「|」（會弄壞表格）`);
  }
  return index;
}

export function buildTable(rules) {
  return ['| 要做的事 | 讀 |', '|------|------|', ...rules.map((r) => `| ${r.when} | \`${r.file}\` |`)].join('\n');
}

function missingFiles(root, index) {
  return [...index.skills, ...index.rules]
    .filter(({ file }) => {
      if (file.startsWith('/') || file.includes('\\') || file.split('/').includes('..')) return true;
      const path = join(root, file);
      return !existsSync(path) || !statSync(path).isFile();
    })
    .map(({ file, line }) => `index.yaml 第 ${line} 行的條目：file 指到的檔不存在：${file}`);
}

/** 找出標記的行號；缺少、重複或順序顛倒都丟錯 */
function findMarkers(lines) {
  const at = (marker) => lines.flatMap((l, i) => (l.trim() === marker ? [i] : []));
  const starts = at(START);
  const ends = at(END);
  const hint = `global.md 要有各佔一行、各出現一次的 ${START} 與 ${END}`;
  if (starts.length === 0 && ends.length === 0) {
    throw new Error(`global.md 還沒有 route-table 標記。${hint}；先在要放短表的位置加上這兩行，再跑 --write`);
  }
  if (starts.length !== 1 || ends.length !== 1) {
    throw new Error(`global.md 的 route-table 標記不成對（start ${starts.length} 個、end ${ends.length} 個）。${hint}`);
  }
  if (starts[0] > ends[0]) throw new Error(`global.md 的 route-table 標記順序顛倒。${hint}`);
  return [starts[0], ends[0]];
}

function differences(expected, actual) {
  const only = (a, b) => {
    const rest = [...b];
    return a.filter((l) => {
      const i = rest.indexOf(l);
      if (i === -1) return true;
      rest.splice(i, 1);
      return false;
    });
  };
  const out = [
    ...only(expected, actual).map((l) => `  缺少：${l}`),
    ...only(actual, expected).map((l) => `  多出：${l}`),
  ];
  return out.length > 0 ? out : ['  列相同但順序不同'];
}

/** 檢查或寫入一個 plugin 根目錄；回傳 { ok, messages } */
export function run(root, { write = false } = {}) {
  try {
    const index = parseIndex(readFileSync(join(root, INDEX), 'utf8'));
    const missing = missingFiles(root, index);
    if (missing.length > 0) return { ok: false, messages: missing };

    const path = join(root, GLOBAL);
    const text = readFileSync(path, 'utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const [start, end] = findMarkers(lines);
    const expected = buildTable(index.rules).split('\n');
    const actual = lines.slice(start + 1, end).map((l) => l.trimEnd());
    while (actual[0] === '') actual.shift();
    while (actual.at(-1) === '') actual.pop();
    const same = actual.join('\n') === expected.join('\n');

    if (write) {
      if (!same) {
        lines.splice(start + 1, end - start - 1, ...expected);
        writeFileSync(path, lines.join(eol));
      }
      return { ok: true, messages: [same ? '短表已是最新，沒有改檔' : `已寫入短表（${index.rules.length} 列）到 ${GLOBAL}`] };
    }
    if (same) return { ok: true, messages: [`短表與 index.yaml 一致（${index.rules.length} 列）`] };
    return {
      ok: false,
      messages: ['global.md 的短表和 index.yaml 不一致（改 index.yaml 後跑 --write）：', ...differences(expected, actual)],
    };
  } catch (error) {
    return { ok: false, messages: [error.message] };
  }
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('用法: node my-plugins/my-workflow/scripts/build-entry.mjs [--write]\n\n  （預設）  唯讀檢查 index.yaml 與 global.md 的短表是否一致\n  --write   把短表寫回 global.md 的 route-table 標記之間\n\n結束碼 0 通過、1 有錯或不一致、2 參數錯誤。');
    return 0;
  }
  const unknown = argv.filter((a) => a !== '--write');
  if (unknown.length > 0) {
    console.error(`未知選項：${unknown.join(' ')}`);
    return 2;
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const { ok, messages } = run(root, { write: argv.includes('--write') });
  (ok ? console.log : console.error)(messages.join('\n'));
  return ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
