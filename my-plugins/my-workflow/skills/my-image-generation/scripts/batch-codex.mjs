#!/usr/bin/env node
// 依清單檔（JSON）用 Codex CLI 依序生成多張圖，每張旁邊寫 .prompt.md，最後輸出總表。
// 共用風格區塊（style）會接在每張 prompt 後面，讓整組圖風格一致。
// 嚴格串行：上一張結束（成功或失敗）才開始下一張，不並行，避免服務限流。
// 已存在的輸出檔會跳過（中斷後可直接重跑續做）；單張失敗繼續下一張，整批累計失敗 3 張就終止。
// 結束碼：0 全部成功、1 參數或清單錯誤、2 Codex 不可用、3 有圖片失敗、5 張數超過 4 張但沒加 --confirmed。

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkCodex, generateImage } from './codex-image.mjs';
import { isSafeBaseName, nextFreePath } from './image-utils.mjs';
import { recordPathFor, renderRecord, today } from './write-record.mjs';

export const EXIT = { OK: 0, USAGE: 1, CODEX_UNAVAILABLE: 2, SOME_FAILED: 3, NEEDS_CONFIRM: 5 };
export const CONFIRM_THRESHOLD = 4;
export const MAX_FAILURES = 3;
export const RATIO_PHRASE = {
  '1:1': 'Square 1:1 composition.',
  '16:9': 'Wide 16:9 composition.',
  '9:16': 'Tall vertical 9:16 composition.',
  '4:3': 'Landscape 4:3 composition.',
  '3:4': 'Portrait 3:4 composition.',
  '3:2': 'Landscape 3:2 composition.',
  '2:3': 'Portrait 2:3 composition.',
  '4:5': 'Portrait 4:5 composition.',
};

const HELP = `用法：
  node batch-codex.mjs --manifest <清單.json> [選項]

選項：
  --dry-run          只印出每張的最終 prompt 與輸出路徑，不生成（給使用者確認用）
  --only <名稱,…>    只生成指定的項目（逗號分隔）；輸出檔已存在時會另存 -v2、-v3…（用於重生）
  --confirmed        要生成的張數超過 ${CONFIRM_THRESHOLD} 張時必須加，代表已取得使用者同意
  --timeout <秒>     每張的逾時，預設 600
  -h, --help         顯示說明

清單檔格式：
{
  "outDir": "generated-images",          // 選填，相對於清單檔所在資料夾；預設 generated-images
  "style": "STYLE: soft watercolor ...", // 選填，接在每張 prompt 後面
  "brief": "整組圖的需求摘要",            // 選填，寫進每張的 .prompt.md
  "items": [
    {
      "name": "2026-11-18-coffee-cover", // 必填，檔名主體：小寫英數與連字號
      "prompt": "A steaming cup ...",    // 必填，這張的畫面內容與構圖（風格交給 style）
      "ratio": "16:9",                   // 選填：${Object.keys(RATIO_PHRASE).join('、')}
      "refs": ["ref/product.png"],       // 選填，參考圖，相對於清單檔所在資料夾
      "section": "第二段：沖煮",          // 選填，對應文章段落，寫進紀錄與總表
      "brief": "這張要表達…"             // 選填，這張的補充說明
    }
  ]
}

結果：每張 <outDir>/<name>.png 與 <name>.prompt.md；總表寫到 <清單檔名>.result.json。
整批累計失敗 ${MAX_FAILURES} 張就終止，其餘標 aborted，總表附失敗原因（stopReason）。
結束碼：0 全部成功、1 參數或清單錯誤、2 Codex 不可用、3 有圖片失敗、5 需要 --confirmed`;

export function parseArgs(argv) {
  const opts = { dryRun: false, confirmed: false, timeout: 600, only: null };
  const val = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${flag} 需要一個值`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h': case '--help': opts.help = true; break;
      case '--dry-run': opts.dryRun = true; break;
      case '--confirmed': opts.confirmed = true; break;
      case '--manifest': opts.manifest = val(a, i); i++; break;
      case '--only': opts.only = val(a, i).split(',').map((s) => s.trim()).filter(Boolean); i++; break;
      case '--timeout': {
        const n = Number(val(a, i)); i++;
        if (!Number.isFinite(n) || n <= 0) throw new Error('--timeout 必須是正數秒數');
        opts.timeout = n; break;
      }
      default: throw new Error(`不認得的參數：${a}`);
    }
  }
  if (opts.help) return opts;
  if (!opts.manifest) throw new Error('需要 --manifest');
  return opts;
}

// 檢查清單內容，回傳錯誤訊息陣列（空陣列代表沒問題）。
export function validateManifest(m) {
  const errors = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return ['清單必須是 JSON 物件'];
  if (!Array.isArray(m.items) || m.items.length === 0) return ['items 必須是非空陣列'];
  if (m.style !== undefined && typeof m.style !== 'string') errors.push('style 必須是字串');
  if (m.outDir !== undefined && typeof m.outDir !== 'string') errors.push('outDir 必須是字串');
  const seen = new Set();
  m.items.forEach((it, i) => {
    const at = `items[${i}]`;
    if (!it || typeof it !== 'object') { errors.push(`${at} 必須是物件`); return; }
    if (!isSafeBaseName(it.name || '')) errors.push(`${at}.name 只能用小寫英數與連字號，且以英數開頭`);
    else if (seen.has(it.name)) errors.push(`${at}.name 重複：${it.name}`);
    else seen.add(it.name);
    if (typeof it.prompt !== 'string' || !it.prompt.trim()) errors.push(`${at}.prompt 必填`);
    if (it.ratio !== undefined && !RATIO_PHRASE[it.ratio]) errors.push(`${at}.ratio 不支援：${it.ratio}`);
    if (it.refs !== undefined && (!Array.isArray(it.refs) || it.refs.some((r) => typeof r !== 'string'))) {
      errors.push(`${at}.refs 必須是字串陣列`);
    }
  });
  return errors;
}

// 組最終 prompt：畫面內容 + 比例句 + 共用風格區塊。prompt 裡已寫了同樣的比例就不重複加。
export function buildFinalPrompt(item, style) {
  const parts = [item.prompt.replace(/\s+/g, ' ').trim()];
  if (item.ratio && !parts[0].includes(item.ratio)) parts.push(RATIO_PHRASE[item.ratio]);
  if (style && style.trim()) parts.push(style.replace(/\s+/g, ' ').trim());
  return parts.join(' ');
}

// 決定這次要生成哪些項目與輸出路徑。
export function planBatch(m, baseDir, only, exists = existsSync) {
  const outDir = resolve(baseDir, m.outDir || 'generated-images');
  const unknown = only ? only.filter((n) => !m.items.some((it) => it.name === n)) : [];
  if (unknown.length) throw new Error(`--only 找不到項目：${unknown.join('、')}`);
  return m.items.map((it) => {
    const first = join(outDir, `${it.name}.png`);
    let action = 'generate';
    let out = first;
    if (only && !only.includes(it.name)) action = 'skip-not-selected';
    else if (exists(first)) {
      if (only) out = nextFreePath(outDir, it.name, 'png', exists); // 指定重生：另存新版號
      else action = 'skip-exists'; // 續跑：已完成的跳過
    }
    return {
      name: it.name,
      section: it.section || null,
      ratio: it.ratio || null,
      out,
      action,
      prompt: buildFinalPrompt(it, m.style),
      refs: (it.refs || []).map((r) => resolve(baseDir, r)),
      brief: [m.brief, it.brief].filter(Boolean).join('\n\n'),
    };
  });
}

// 依序執行計畫。失敗累計到 MAX_FAILURES 就終止，剩下要生成的標 aborted。
export function runPlan(plan, generate, log = () => {}) {
  const results = [];
  const errors = [];
  const total = plan.filter((p) => p.action === 'generate').length;
  let n = 0;
  for (const p of plan) {
    const base = { name: p.name, section: p.section };
    if (p.action !== 'generate') {
      results.push({ ...base, status: p.action, file: p.action === 'skip-exists' ? p.out : null });
      continue;
    }
    if (errors.length >= MAX_FAILURES) {
      results.push({ ...base, status: 'aborted', file: null });
      continue;
    }
    log(`[${++n}/${total}] ${p.name} 生成中…`);
    try {
      results.push({ ...base, status: 'ok', ...generate(p) });
    } catch (e) {
      results.push({ ...base, status: 'failed', error: e.message });
      errors.push(`${p.name}：${e.message.split('\n')[0]}`);
      log(`  失敗：${e.message.split('\n')[0]}`);
    }
  }
  const stopReason = errors.length >= MAX_FAILURES
    ? `失敗 ${errors.length} 次，已終止生圖。原因：\n- ${errors.join('\n- ')}`
    : null;
  if (stopReason) log(stopReason);
  return { results, stopReason };
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    console.error(`錯誤：${e.message}\n\n${HELP}`);
    process.exit(EXIT.USAGE);
  }
  if (opts.help) { console.log(HELP); return; }

  const manifestPath = resolve(opts.manifest);
  if (!existsSync(manifestPath)) { console.error(`錯誤：找不到清單檔：${manifestPath}`); process.exit(EXIT.USAGE); }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (e) {
    console.error(`錯誤：清單檔不是有效 JSON：${e.message}`);
    process.exit(EXIT.USAGE);
  }
  const errors = validateManifest(manifest);
  if (errors.length) { console.error(`錯誤：清單有問題：\n- ${errors.join('\n- ')}`); process.exit(EXIT.USAGE); }

  let plan;
  try {
    plan = planBatch(manifest, dirname(manifestPath), opts.only);
  } catch (e) {
    console.error(`錯誤：${e.message}`);
    process.exit(EXIT.USAGE);
  }
  const todo = plan.filter((p) => p.action === 'generate');

  if (opts.dryRun) {
    console.log(JSON.stringify({ dryRun: true, toGenerate: todo.length, plan }, null, 2));
    return;
  }
  if (todo.length === 0) {
    console.log(JSON.stringify({ ok: true, message: '沒有要生成的項目（都已存在或未選取）', plan }, null, 2));
    return;
  }
  if (todo.length > CONFIRM_THRESHOLD && !opts.confirmed) {
    console.error(`錯誤：這次要生成 ${todo.length} 張，超過 ${CONFIRM_THRESHOLD} 張。先用 --dry-run 給使用者確認，同意後加 --confirmed 再跑。`);
    process.exit(EXIT.NEEDS_CONFIRM);
  }
  for (const p of todo) {
    const missing = p.refs.filter((r) => !existsSync(r));
    if (missing.length) { console.error(`錯誤：${p.name} 的參考圖不存在：${missing.join('、')}`); process.exit(EXIT.USAGE); }
  }

  const status = checkCodex();
  if (!status.ok) { console.error(`錯誤：${status.reason}`); process.exit(EXIT.CODEX_UNAVAILABLE); }
  console.error(`Codex：${status.version}｜共 ${todo.length} 張，依序生成`);

  const { results, stopReason } = runPlan(plan, (p) => {
    const started = Date.now();
    const r = generateImage({ prompt: p.prompt, out: p.out, refs: p.refs, timeout: opts.timeout });
    const record = recordPathFor(r.file);
    if (!existsSync(record)) {
      writeFileSync(record, renderRecord({
        imageName: basename(r.file), date: today(), route: 'codex-cli', model: null,
        format: r.format, width: r.width, height: r.height, bytes: r.bytes,
        brief: p.brief, prompt: p.prompt,
        note: `批次生成（${basename(manifestPath)}）${p.section ? `，對應：${p.section}` : ''}`,
      }), { encoding: 'utf8', flag: 'wx' });
    }
    return { file: r.file, record, width: r.width, height: r.height, seconds: Math.round((Date.now() - started) / 1000) };
  }, (m) => console.error(m));

  const failed = results.filter((r) => r.status === 'failed').length;
  const summary = { ok: failed === 0, manifest: manifestPath, generated: results.filter((r) => r.status === 'ok').length, failed, ...(stopReason ? { stopReason } : {}), results };
  const resultPath = join(dirname(manifestPath), `${basename(manifestPath, extname(manifestPath))}.result.json`);
  writeFileSync(resultPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ ...summary, resultFile: resultPath }, null, 2));
  if (failed) process.exit(EXIT.SOME_FAILED);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
