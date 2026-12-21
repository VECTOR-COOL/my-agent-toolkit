#!/usr/bin/env node
// 生一張圖的統一入口：依圖的類型選 Codex CLI 或 agy（Antigravity CLI），失敗時自動改用另一個（互相備援）。
// Gemini CLI 是付費途徑，只在 --engine gemini 時使用，不在自動排序與備援裡。
// 只用 Node 內建模組。結束碼：0 成功、1 參數錯誤、2 兩個途徑都不可用、3 有途徑可用但都生成失敗。

import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as agy from './agy-image.mjs';
import { RATIO_PHRASE } from './batch-codex.mjs';
import { briefFromSpec, loadSpec } from './build-prompt.mjs';
import * as codex from './codex-image.mjs';
import * as gemini from './gemini-image.mjs';
import { resolveOut } from './image-utils.mjs';
import { recordPathFor, renderRecord, today } from './write-record.mjs';

export const EXIT = { OK: 0, USAGE: 1, ALL_UNAVAILABLE: 2, ALL_FAILED: 3 };
export const AUTO_ENGINES = ['codex', 'agy'];
// gemini 每張都向 API Key 收費，只有使用者指定才用。
export const ENGINES = [...AUTO_ENGINES, 'gemini'];

// 類型 → 先用哪個。依據見 references/routing.md。
export const KIND_ORDER = {
  text: ['codex', 'agy'],          // 圖中有文字、標語、海報字、UI、資訊圖：Codex 字比較準、可輸出 PNG
  design: ['codex', 'agy'],        // 精確版面、指定元素位置、icon 風格、要 PNG 的素材
  illustration: ['codex', 'agy'],  // 一般插畫：Codex 可指定檔名與 PNG，排第一
  photo: ['agy', 'codex'],         // 照片寫實、產品情境、人像、食物、風景
  edit: ['agy', 'codex'],          // 依參考圖修改、延伸、換背景、保持角色一致
  general: ['codex', 'agy'],
};
export const KINDS = Object.keys(KIND_ORDER);

const HELP = `用法：
  node generate-image.mjs --spec <規格檔.md> [選項]                    （建議：用 templates/image-spec.example.md 填好）
  node generate-image.mjs --prompt-file <檔案> --out <輸出.png> [選項]

必要（三選一）：
  --spec <路徑>             規格檔；prompt、out、kind、aspect、engine、ref 都從檔案來，命令列選項可覆蓋。
                            成功後在圖旁寫 .prompt.md 紀錄並複製一份 .spec.md（可拿來重生）
  --prompt-file <路徑> 或 --prompt <文字>，加上 --out <路徑>
  --out 只給檔名且設了 MY_IMAGE_GEN_LIBRARY 時存進媒體庫；agy 產出 JPEG 時副檔名自動改 .jpg

選項：
  --kind <類型>             ${KINDS.join('、')}（預設 general），決定先用哪個途徑
  --engine <途徑>           auto（預設，依 --kind）、codex、agy、gemini（付費，Gemini CLI＋API Key）；
                            指定時仍會在失敗時改用其他途徑（備援只用 codex、agy）
  --no-fallback             只用第一個途徑，失敗不換
  --aspect <比例>           ${Object.keys(RATIO_PHRASE).join('、')}
  --ref <圖檔>              參考圖，可重複
  --timeout <秒>            每個途徑的逾時，預設 600
  --overwrite               允許覆寫輸出檔
  --check                   只檢查各途徑是否可用（不生成、不花錢）
  -h, --help                顯示說明

結束碼：0 成功、1 參數錯誤、2 兩個途徑都不可用、3 都生成失敗`;

export function parseArgs(argv) {
  const opts = { refs: [], kind: 'general', engine: 'auto', fallback: true, timeout: 600, overwrite: false, check: false, help: false };
  const needValue = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${flag} 需要一個值`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h':
      case '--help': opts.help = true; break;
      case '--check': opts.check = true; break;
      case '--overwrite': opts.overwrite = true; break;
      case '--no-fallback': opts.fallback = false; break;
      case '--prompt-file': opts.promptFile = needValue(a, i); i++; break;
      case '--prompt': opts.prompt = needValue(a, i); i++; break;
      case '--out': opts.out = needValue(a, i); i++; break;
      case '--ref': opts.refs.push(needValue(a, i)); i++; break;
      case '--kind': opts.kind = needValue(a, i); i++; break;
      case '--engine': opts.engine = needValue(a, i); i++; break;
      case '--aspect': opts.aspect = needValue(a, i); i++; break;
      case '--timeout': {
        const n = Number(needValue(a, i)); i++;
        if (!Number.isFinite(n) || n <= 0) throw new Error('--timeout 必須是正數秒數');
        opts.timeout = n; break;
      }
      default: throw new Error(`不認得的參數：${a}`);
    }
  }
  if (!KINDS.includes(opts.kind)) throw new Error(`--kind 只能是：${KINDS.join('、')}`);
  if (!['auto', ...ENGINES].includes(opts.engine)) throw new Error(`--engine 只能是 auto、${ENGINES.join('、')}`);
  if (opts.aspect && !RATIO_PHRASE[opts.aspect]) throw new Error(`--aspect 只能是：${Object.keys(RATIO_PHRASE).join('、')}`);
  if (opts.help || opts.check) return opts;
  if (!opts.prompt && !opts.promptFile) throw new Error('需要 --prompt 或 --prompt-file');
  if (opts.prompt && opts.promptFile) throw new Error('--prompt 與 --prompt-file 只能擇一');
  if (!opts.out) throw new Error('需要 --out');
  return opts;
}

// 規格檔 → 等效的命令列參數。out 有資料夾的相對路徑以規格檔所在資料夾為準；只給檔名交給 resolveOut 處理。
export function specToArgv(spec, specDir) {
  const s = spec.settings;
  const out = basename(s.out) === s.out || isAbsolute(s.out) ? s.out : resolve(specDir, s.out);
  const argv = ['--prompt', spec.prompt, '--out', out, '--kind', s.kind, '--aspect', s.aspect];
  if (s.engine && s.engine !== 'auto') argv.push('--engine', s.engine);
  for (const r of spec.refs) argv.push('--ref', isAbsolute(r) ? r : resolve(specDir, r));
  return argv;
}

// 把 --spec <檔> 展開成參數，接在命令列其他參數前面（後面的值會覆蓋）。
export function expandSpecArgs(argv) {
  const i = argv.indexOf('--spec');
  if (i === -1) return { argv, spec: null, specPath: null };
  const specPath = argv[i + 1];
  if (!specPath || specPath.startsWith('--')) throw new Error('--spec 需要一個值');
  const spec = loadSpec(specPath);
  const rest = [...argv.slice(0, i), ...argv.slice(i + 2)];
  return { argv: [...specToArgv(spec, dirname(resolve(specPath))), ...rest], spec, specPath };
}

// 規格模式成功後：圖旁寫 .prompt.md 紀錄、複製 .spec.md。已存在就不覆寫。
export function saveSpecArtifacts({ spec, specPath, result, engine }) {
  const record = recordPathFor(result.file);
  const specCopy = join(dirname(result.file), `${basename(result.file, extname(result.file))}.spec.md`);
  const saved = {};
  if (!existsSync(record)) {
    writeFileSync(record, renderRecord({
      imageName: basename(result.file), date: today(), route: `${engine}-cli`, model: null,
      format: result.format, width: result.width, height: result.height, bytes: result.bytes,
      brief: briefFromSpec(spec), prompt: spec.prompt,
    }), { encoding: 'utf8', flag: 'wx' });
    saved.record = record;
  }
  if (resolve(specPath) !== resolve(specCopy) && !existsSync(specCopy)) {
    copyFileSync(specPath, specCopy);
    saved.spec = specCopy;
  }
  return saved;
}

export function engineOrder({ kind = 'general', engine = 'auto', fallback = true }) {
  const base = engine === 'auto' ? KIND_ORDER[kind] : [engine, ...AUTO_ENGINES.filter((e) => e !== engine)];
  return fallback ? [...base] : [base[0]];
}

// Codex 沒有比例參數，把比例寫進 prompt；agy 由 agy-image 自己寫進指示。
export function promptForCodex(prompt, aspect) {
  return aspect ? `${String(prompt).trim()}\n\n${RATIO_PHRASE[aspect]}` : String(prompt).trim();
}

export const defaultEngines = {
  gemini: {
    check: () => gemini.checkGemini(),
    generate: (o) => gemini.generateImage({
      prompt: o.prompt, out: o.out, refs: o.refs, aspect: o.aspect, timeout: o.timeout, overwrite: o.overwrite,
    }),
  },
  codex: {
    check: () => codex.checkCodex(),
    generate: (o) => codex.generateImage({
      prompt: promptForCodex(o.prompt, o.aspect), out: o.out, refs: o.refs, timeout: o.timeout, overwrite: o.overwrite,
    }),
  },
  agy: {
    check: () => agy.checkAgy(),
    generate: (o, status) => agy.generateImage({
      prompt: o.prompt, out: o.out, refs: o.refs, aspect: o.aspect, timeout: o.timeout, overwrite: o.overwrite, bin: status.bin,
    }),
  },
};

// 依序嘗試；參數錯誤（exitCode 1）不換途徑，直接丟出。回傳 { result, engine, attempts }。
export function runWithFallback(order, opts, engines = defaultEngines, log = () => {}) {
  const attempts = [];
  for (const name of order) {
    const status = engines[name].check();
    if (!status.ok) {
      attempts.push({ engine: name, ok: false, stage: 'check', error: status.reason });
      log(`[${name}] 不可用：${status.reason}`);
      continue;
    }
    log(`[${name}] 生成中…`);
    try {
      const result = engines[name].generate(opts, status);
      attempts.push({ engine: name, ok: true });
      return { result, engine: name, attempts };
    } catch (e) {
      if (e.exitCode === 1) throw e;
      attempts.push({ engine: name, ok: false, stage: 'generate', error: e.message });
      log(`[${name}] 失敗：${e.message.split('\n')[0]}`);
    }
  }
  const err = new Error(attempts.map((a) => `[${a.engine}] ${a.stage === 'check' ? '不可用' : '生成失敗'}：${a.error}`).join('\n'));
  err.exitCode = attempts.every((a) => a.stage === 'check') ? EXIT.ALL_UNAVAILABLE : EXIT.ALL_FAILED;
  err.attempts = attempts;
  throw err;
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  let specInfo = { spec: null, specPath: null };
  try {
    specInfo = expandSpecArgs(argv);
    opts = parseArgs(specInfo.argv);
  } catch (e) {
    console.error(`錯誤：${e.message}\n\n${HELP}`);
    process.exit(EXIT.USAGE);
  }
  if (opts.help) {
    console.log(HELP);
    return;
  }
  if (opts.check) {
    const report = Object.fromEntries(ENGINES.map((n) => [n, defaultEngines[n].check()]));
    console.log(JSON.stringify(report, null, 2));
    process.exit(AUTO_ENGINES.some((n) => report[n].ok) ? EXIT.OK : EXIT.ALL_UNAVAILABLE);
  }
  if (opts.promptFile) {
    if (!existsSync(opts.promptFile)) {
      console.error(`錯誤：找不到 prompt 檔：${opts.promptFile}`);
      process.exit(EXIT.USAGE);
    }
    opts.prompt = readFileSync(opts.promptFile, 'utf8');
  }
  opts.out = resolveOut(opts.out);
  const order = engineOrder(opts);
  console.log(`途徑順序：${order.join(' → ')}（kind=${opts.kind}）`);
  try {
    const { result, engine, attempts } = runWithFallback(order, opts, defaultEngines, (m) => console.log(m));
    const saved = specInfo.spec ? saveSpecArtifacts({ ...specInfo, result, engine }) : {};
    console.log(JSON.stringify({ ok: true, engine, fellBack: engine !== order[0], attempts, ...result, saved }, null, 2));
  } catch (e) {
    console.error(`錯誤：${e.message}`);
    process.exit(e.exitCode ?? EXIT.ALL_FAILED);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
