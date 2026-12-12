#!/usr/bin/env node
// 讀生圖規格檔（templates/image-spec.example.md 填好的版本），檢查有沒有漏填，組出最終英文 prompt。
// 只用 Node 內建模組。結束碼：0 通過、1 參數錯誤或規格不完整。

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIELD_ORDER = ['medium', 'subject', 'action', 'setting', 'composition', 'camera', 'lighting', 'color', 'mood', 'details', 'text', 'avoid'];
export const REQUIRED_FIELDS = ['medium', 'subject', 'setting', 'composition', 'lighting', 'color', 'text'];
export const REQUIRED_SETTINGS = ['out', 'kind', 'aspect'];
const PLACEHOLDER = /[⟨⟩]/;
const NONE = /^(none|n\/a|-|無)$/i;

const HELP = `用法：
  node build-prompt.mjs --spec <規格檔.md> [--json]

讀規格檔，檢查必填欄位、未替換的 ⟨…⟩，組出最終 prompt 並印出。
  --json      以 JSON 輸出（settings、reasoning、prompt）
  -h, --help  顯示說明

規格檔範本：templates/image-spec.example.md
結束碼：0 通過、1 參數錯誤或規格不完整`;

function stripComments(text) {
  return String(text).replace(/<!--[\s\S]*?-->/g, '');
}

// 解析規格檔：# 標題、## 設定（- key: value）、## 理解與推理（原文保留）、### 欄位（內容到下一個標題為止）。
export function parseSpec(text) {
  const lines = stripComments(text).split(/\r?\n/);
  const spec = { title: '', settings: {}, refs: [], reasoning: '', fields: {} };
  let h2 = '';
  let field = null;
  const reasoning = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    let m;
    if ((m = line.match(/^#\s+(.+)$/))) {
      spec.title = m[1].replace(/^生圖規格[:：]\s*/, '').trim();
      continue;
    }
    if ((m = line.match(/^##\s+(.+)$/))) {
      h2 = m[1].trim();
      field = null;
      continue;
    }
    if ((m = line.match(/^###\s+(.+)$/))) {
      field = m[1].trim().toLowerCase();
      spec.fields[field] = '';
      continue;
    }
    if (field) {
      if (line.trim()) spec.fields[field] = spec.fields[field] ? `${spec.fields[field]} ${line.trim()}` : line.trim();
      continue;
    }
    if (h2.includes('設定') && (m = line.match(/^\s*[-*]\s*([A-Za-z]+)\s*:\s*(.*)$/))) {
      const key = m[1].toLowerCase();
      const value = m[2].trim();
      if (key === 'ref') {
        if (value && !NONE.test(value)) spec.refs.push(value);
      } else {
        spec.settings[key] = value;
      }
      continue;
    }
    if (h2.includes('推理')) reasoning.push(line);
  }
  spec.reasoning = reasoning.join('\n').trim();
  return spec;
}

export function validateSpec(spec) {
  const errors = [];
  if (!spec.title || PLACEHOLDER.test(spec.title)) errors.push('標題沒填（# 生圖規格：<主題>）');
  for (const key of REQUIRED_SETTINGS) {
    const v = spec.settings[key];
    if (!v) errors.push(`設定缺少 ${key}`);
    else if (PLACEHOLDER.test(v)) errors.push(`設定 ${key} 還是範本內容：${v}`);
  }
  for (const r of spec.refs) if (PLACEHOLDER.test(r)) errors.push(`設定 ref 還是範本內容：${r}`);
  if (!spec.reasoning) errors.push('「理解與推理」是空的：先想清楚用途、重點、補上的細節與驗收清單');
  // 每個頂層項目「- 名稱：內容」都要有內容；內容寫在下面縮排子項目也算。
  const rLines = spec.reasoning.split('\n');
  rLines.forEach((line, i) => {
    const m = line.match(/^[-*]\s*([^：:]+)[：:]\s*(.*)$/);
    if (!m) return;
    let body = m[2].trim();
    for (let j = i + 1; j < rLines.length && !/^[-*]\s/.test(rLines[j]); j++) body += rLines[j].trim();
    if (!body || PLACEHOLDER.test(body)) errors.push(`「理解與推理」的「${m[1].trim()}」沒填`);
  });
  for (const f of REQUIRED_FIELDS) {
    if (!spec.fields[f]) errors.push(`Prompt 欄位缺少必填的 ${f}`);
  }
  for (const [f, v] of Object.entries(spec.fields)) {
    if (!FIELD_ORDER.includes(f)) errors.push(`不認得的 Prompt 欄位：${f}（可用：${FIELD_ORDER.join('、')}）`);
    else if (PLACEHOLDER.test(v)) errors.push(`Prompt 欄位 ${f} 還是範本內容`);
  }
  return errors;
}

function sentence(s) {
  const t = String(s).trim().replace(/[\s.]+$/, '');
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : '';
}

const has = (v) => v && !NONE.test(v.trim());

// 依 prompt-writing.md 的順序組成一段英文：媒材＋主體＋動作＋場景 → 構圖 → 鏡頭 → 光線 → 色彩 → 氛圍 → 細節 → 文字 → 排除。
export function assemblePrompt(fields) {
  const f = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, String(v || '').trim()]));
  const opening = [`${f.medium} ${f.subject}`.trim(), has(f.action) ? f.action : '', f.setting].filter(Boolean).join(', ');
  const parts = [sentence(opening)];
  for (const k of ['composition', 'camera', 'lighting', 'color']) if (has(f[k])) parts.push(sentence(f[k]));
  if (has(f.mood)) parts.push(sentence(/^the mood/i.test(f.mood) ? f.mood : `The mood is ${f.mood}`));
  if (has(f.details)) parts.push(sentence(f.details));
  parts.push(has(f.text) ? sentence(`Text in the image, spelled exactly as quoted: ${f.text}`) : 'No text or lettering in the image.');
  if (has(f.avoid)) parts.push(sentence(`Avoid ${f.avoid}`));
  return parts.join(' ');
}

// 讀檔＋檢查＋組裝；不完整時丟錯（訊息列出全部問題）。
export function loadSpec(path) {
  if (!existsSync(path)) throw new Error(`找不到規格檔：${path}`);
  const spec = parseSpec(readFileSync(path, 'utf8'));
  const errors = validateSpec(spec);
  if (errors.length) throw new Error(`規格檔不完整（${errors.length} 項）：\n- ${errors.join('\n- ')}`);
  return { ...spec, prompt: assemblePrompt(spec.fields) };
}

// 寫進 .prompt.md 的需求摘要：主題、設定、推理。
export function briefFromSpec(spec) {
  const s = spec.settings;
  return [
    `- 主題：${spec.title}`,
    `- 類型：${s.kind}｜比例：${s.aspect}｜途徑：${s.engine || 'auto'}${spec.refs.length ? `｜參考圖：${spec.refs.join('、')}` : ''}`,
    '',
    '### 理解與推理',
    '',
    spec.reasoning,
  ].join('\n');
}

export function main(argv = process.argv.slice(2)) {
  let path;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { console.log(HELP); return; }
    if (a === '--json') { json = true; continue; }
    if (a === '--spec' && argv[i + 1]) { path = argv[++i]; continue; }
    console.error(`錯誤：不認得的參數：${a}\n\n${HELP}`);
    process.exit(1);
  }
  if (!path) {
    console.error(`錯誤：需要 --spec\n\n${HELP}`);
    process.exit(1);
  }
  try {
    const spec = loadSpec(path);
    if (json) {
      console.log(JSON.stringify({ ok: true, title: spec.title, settings: spec.settings, refs: spec.refs, prompt: spec.prompt }, null, 2));
    } else {
      console.log(`主題：${spec.title}`);
      console.log(`設定：${Object.entries(spec.settings).map(([k, v]) => `${k}=${v}`).join('｜')}${spec.refs.length ? `｜ref=${spec.refs.join(',')}` : ''}`);
      console.log(`\n最終 prompt（${spec.prompt.length} 字元）：\n${spec.prompt}`);
    }
  } catch (e) {
    console.error(`錯誤：${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
