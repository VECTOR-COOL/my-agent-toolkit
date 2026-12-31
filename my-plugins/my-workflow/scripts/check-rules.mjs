#!/usr/bin/env node
/**
 * my-workflow 規則檢查（唯讀，零依賴）。
 *
 * 檢查：
 *   1. rules/、skills/ 內 markdown 的相對連結與「rules/<名>.md」文字引用都指得到檔
 *   2. rules/*.md 每個檔都在 index.yaml 登記，登記的檔都存在
 *   3. 附日期規則對照表每一條的日期與關鍵句，在「全文位置」那個檔找得到
 *   4. skill 的 description 單一與合計字元數在上限內
 *
 * 誤報用對照表更新關鍵句放行，不在這裡寫死例外。
 *
 * 用法：node my-plugins/my-workflow/scripts/check-rules.mjs [--help]
 * 結束碼：0 通過；1 有錯；2 參數錯誤
 */

import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseIndex } from './build-entry.mjs';

export const DESCRIPTION_LIMIT = 300;
export const DESCRIPTION_TOTAL_LIMIT = 2400;
export const MAP = 'docs/plans/2026-12-31-slim-context-load-map.md';

const INDEX = 'skills/my-workflow/references/index.yaml';
const MAP_HEADING = '附日期規則對照表';
// 這些目錄裡的路徑指的是使用者專案，不是本 plugin
const PROJECT_DIRS = ['.agents', '.claude', '.cursor'];

const readText = (path) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
const isFile = (path) => existsSync(path) && statSync(path).isFile();

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      if (entry.name === 'node_modules') return [];
      const full = join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
}

/** 拿掉 fenced code 與行內 code 的內容（保留行數），裡面的連結是範例 */
function stripCode(text) {
  let fence;
  return text
    .split('\n')
    .map((line) => {
      const mark = line.match(/^\s*(`{3,}|~{3,})/);
      if (fence) {
        if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length) fence = undefined;
        return '';
      }
      if (mark) {
        fence = mark[1];
        return '';
      }
      return line.replace(/(`+)(?:(?!\1).)+\1/g, '``');
    })
    .join('\n');
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

function checkLinks(root) {
  const errors = [];
  let count = 0;
  const files = [...walk(join(root, 'rules')), ...walk(join(root, 'skills'))].filter((f) => f.endsWith('.md'));

  for (const file of files) {
    const rel = relative(root, file).replaceAll('\\', '/');
    const parts = rel.split('/');
    // templates/ 是要複製到別的專案的內容，裡面的路徑相對於那個專案
    if (parts.includes('templates')) continue;
    const text = readText(file);
    const here = dirname(file);

    for (const m of stripCode(text).matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      const target = m[1].split('#')[0];
      if (target === '' || /^[a-z][a-z0-9+.-]*:/i.test(m[1]) || /[<>{}*$]/.test(m[1])) continue;
      // 指到使用者專案的範本連結
      if (target.split('/').some((p) => PROJECT_DIRS.includes(p))) continue;
      count += 1;
      let decoded = target;
      try {
        decoded = decodeURIComponent(target);
      } catch {
        // 不是合法的百分比編碼就照原文找
      }
      if (!existsSync(resolve(here, decoded))) errors.push(`${rel}:${lineOf(stripCode(text), m.index)} 連結指不到檔：${m[1]}`);
    }

    for (const m of text.matchAll(/(?<![\w./-])(?:[\w.-]+\/)*rules\/[\w-]+\.md(?![\w-])/g)) {
      const ref = m[0];
      if (ref.split('/').some((p) => PROJECT_DIRS.includes(p))) continue;
      count += 1;
      const skillDir = parts[0] === 'skills' && parts.length > 2 ? join(root, 'skills', parts[1]) : undefined;
      const bases = ref.startsWith('.') ? [here] : [root, here, skillDir, resolve(root, '..', '..')].filter(Boolean);
      if (!bases.some((base) => isFile(resolve(base, ref)))) errors.push(`${rel}:${lineOf(text, m.index)} 引用的規則檔不存在：${ref}`);
    }
  }
  return { errors: [...new Set(errors)], message: `連結與規則檔引用都指得到（${count} 處）` };
}

function checkIndex(root) {
  let index;
  try {
    index = parseIndex(readText(join(root, INDEX)));
  } catch (error) {
    return { errors: [error.message] };
  }
  const entries = [...index.skills, ...index.rules];
  const registered = new Set(entries.map((e) => e.file));
  const dir = join(root, 'rules');
  const rules = existsSync(dir)
    ? readdirSync(dir).filter((name) => name.endsWith('.md')).sort().map((name) => `rules/${name}`)
    : [];
  const errors = [
    ...rules.filter((f) => !registered.has(f)).map((f) => `${f} 沒有在 index.yaml 登記`),
    ...entries.filter((e) => !isFile(join(root, e.file))).map((e) => `index.yaml 登記的檔不存在：${e.file}`),
  ];
  return { errors, message: `rules/ 的 ${rules.length} 個檔都有登記，登記的 ${entries.length} 個檔都存在` };
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));
const fragments = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/** 只讀「附日期規則對照表」那一節的表格 */
export function parseRuleMap(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{2,6}\s/.test(l) && l.includes(MAP_HEADING));
  if (start === -1) throw new Error(`對照表找不到「${MAP_HEADING}」一節`);
  let header;
  const rows = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(line)) break;
    if (!line.trim().startsWith('|')) {
      if (header) break;
      continue;
    }
    const row = cells(line);
    if (!header) {
      header = row;
      continue;
    }
    if (row.every((c) => /^:?-+:?$/.test(c))) continue;
    rows.push(row);
  }
  const column = (name) => {
    const i = header ? header.indexOf(name) : -1;
    if (i === -1) throw new Error(`對照表缺「${name}」欄`);
    return i;
  };
  const [id, date, key, where] = ['編號', '日期', '關鍵句', '全文位置'].map(column);
  const status = header.indexOf('狀態');
  if (rows.length === 0) throw new Error('對照表沒有任何一條規則');
  return rows.map((row) => ({
    id: row[id] ?? '',
    dates: (row[date] ?? '').match(/\d{4}-\d{2}-\d{2}/g) ?? [],
    keys: fragments(row[key] ?? ''),
    files: fragments(row[where] ?? ''),
    status: status === -1 ? '' : (row[status] ?? ''),
  }));
}

function checkRuleMap(root) {
  let rows;
  try {
    rows = parseRuleMap(readText(join(root, MAP)));
  } catch (error) {
    return { errors: [error.code === 'ENOENT' ? `找不到對照表 ${MAP}` : error.message] };
  }
  const errors = [];
  for (const { id, dates, keys, files, status } of rows) {
    const note = status && status !== '已在' ? `（狀態：${status}）` : '';
    const fail = (message) => errors.push(`附日期規則 ${id}：${message}${note}`);
    if (dates.length === 0) fail('沒有日期');
    if (keys.length === 0) fail('還沒填關鍵句');
    if (files.length !== 1) {
      fail(`全文位置要剛好一個檔，現在 ${files.length} 個`);
      continue;
    }
    const path = join(root, files[0]);
    if (!isFile(path)) {
      fail(`全文位置的檔不存在：${files[0]}`);
      continue;
    }
    const content = readText(path);
    const missing = [...dates, ...keys].filter((s) => !content.includes(s));
    if (missing.length > 0) fail(`${files[0]} 找不到「${missing.join('」「')}」`);
  }
  return { errors, message: `附日期規則 ${rows.length} 條都找得到` };
}

/** 取 frontmatter 的 description；支援單行、引號、區塊（> |）與縮排續行 */
export function readDescription(text) {
  const front = text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!front) return undefined;
  const lines = front[1].split('\n');
  const at = lines.findIndex((l) => /^description:(\s|$)/.test(l));
  if (at === -1) return undefined;
  const first = lines[at].slice('description:'.length).trim();
  const rest = [];
  for (const line of lines.slice(at + 1)) {
    if (line.trim() !== '' && !/^\s/.test(line)) break;
    rest.push(line.trim());
  }
  while (rest.at(-1) === '') rest.pop();
  const block = first.match(/^([>|])[+-]?$/);
  if (block) return rest.join(block[1] === '|' ? '\n' : ' ').trim();
  const value = [first, ...rest].filter(Boolean).join(' ');
  if (value.length > 1 && value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.length > 1 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}

function checkDescriptions(root) {
  const dir = join(root, 'skills');
  const names = existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && isFile(join(dir, e.name, 'SKILL.md'))).map((e) => e.name).sort()
    : [];
  const errors = [];
  let total = 0;
  for (const name of names) {
    const description = readDescription(readText(join(dir, name, 'SKILL.md')));
    if (!description) {
      errors.push(`skills/${name}/SKILL.md 讀不到 description`);
      continue;
    }
    const length = [...description].length;
    total += length;
    if (length > DESCRIPTION_LIMIT) errors.push(`skills/${name}/SKILL.md 的 description ${length} 字元，上限 ${DESCRIPTION_LIMIT}`);
  }
  if (total > DESCRIPTION_TOTAL_LIMIT) errors.push(`${names.length} 個 skill 的 description 合計 ${total} 字元，上限 ${DESCRIPTION_TOTAL_LIMIT}`);
  return { errors, message: `${names.length} 個 skill 的 description 合計 ${total} 字元（上限 ${DESCRIPTION_TOTAL_LIMIT}）` };
}

/** 檢查一個 plugin 根目錄；回傳 { ok, messages }，失敗時 messages 只列問題 */
export function run(root) {
  const errors = [];
  const passed = [];
  for (const check of [checkLinks, checkIndex, checkRuleMap, checkDescriptions]) {
    try {
      const result = check(root);
      if (result.errors.length > 0) errors.push(...result.errors);
      else passed.push(result.message);
    } catch (error) {
      errors.push(`${check.name} 執行失敗：${error.message}`);
    }
  }
  return errors.length > 0 ? { ok: false, messages: errors } : { ok: true, messages: passed };
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`用法: node my-plugins/my-workflow/scripts/check-rules.mjs\n\n唯讀檢查：相對連結與 rules/ 引用、index.yaml 登記、附日期規則對照表、\nskill 的 description 字元數（單一 ${DESCRIPTION_LIMIT}、合計 ${DESCRIPTION_TOTAL_LIMIT}）。\n\n結束碼 0 通過、1 有錯、2 參數錯誤。`);
    return 0;
  }
  if (argv.length > 0) {
    console.error(`未知選項：${argv.join(' ')}`);
    return 2;
  }
  const { ok, messages } = run(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  for (const message of messages) console.log(`${ok ? '✓' : '✗'} ${message}`);
  console.log(ok ? '\n通過' : `\n未通過：${messages.length} 個問題`);
  return ok ? 0 : 1;
}

function isEntryPoint() {
  try {
    return realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2));
