#!/usr/bin/env node
// 透過本機 Gemini CLI 的 nanobanana 擴充功能產生一張圖片，驗證後存到指定位置。
// 只用 Node 內建模組。失敗回非零碼：1 參數錯誤、2 Gemini CLI 不可用、3 生成失敗。
//
// 付費途徑：Gemini CLI 本身不能產圖，nanobanana 走 Gemini API Key，生圖模型沒有免費額度。
// 所以 generate-image.mjs 只在明確指定 --engine gemini 時才用它，不放進自動排序與備援。

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ASPECTS, findNewImages, outPathForType, parseAgyOutput as parseJsonOutput } from './agy-image.mjs';
import { quoteForCmd } from './codex-image.mjs';
import { detectImageType, imageSize, makeWorkDir, resolveOut } from './image-utils.mjs';

export const EXIT = { OK: 0, USAGE: 1, GEMINI_UNAVAILABLE: 2, GENERATION_FAILED: 3 };
export const UNAVAILABLE_MARKER = 'IMAGE_GENERATION_UNAVAILABLE';
export const EXTENSION = 'nanobanana';
export const EXTENSION_URL = 'https://github.com/gemini-cli-extensions/nanobanana';
export const OUTPUT_DIR = 'nanobanana-output';
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const HELP = `用法：
  node gemini-image.mjs --prompt-file <檔案> --out <輸出.png> [選項]
  node gemini-image.mjs --prompt "<英文 prompt>" --out <輸出.png> [選項]

注意：付費途徑。每張圖都向 Gemini API Key 的帳號收費，沒有免費額度。

必要：
  --prompt-file <路徑>   prompt 文字檔（與 --prompt 擇一）
  --prompt <文字>        直接給 prompt（與 --prompt-file 擇一）
  --out <路徑>           輸出圖檔路徑；副檔名和實際格式不符時會改成正確副檔名並在結果標示

選項：
  --aspect <比例>        ${ASPECTS.join('、')}（寫進指示，擴充功能不保證照做）
  --ref <圖檔>           參考圖，只支援一張（改圖）
  --timeout <秒>         逾時秒數，預設 420
  --overwrite            輸出檔已存在時允許覆寫（預設拒絕）
  --check                只檢查 CLI、擴充功能與 API Key 是否就緒，不生成、不花錢
  -h, --help             顯示說明

環境變數：
  NANOBANANA_API_KEY     Gemini API Key（沒設時擴充功能改用 GEMINI_API_KEY）
  NANOBANANA_MODEL       生圖模型（沒設用擴充功能預設）
  MY_IMAGE_GEN_TMPDIR    暫存根目錄（預設系統暫存）

結束碼：0 成功、1 參數錯誤、2 Gemini CLI 不可用、3 生成失敗`;

export class GenerationError extends Error {
  constructor(exitCode, message) {
    super(message);
    this.exitCode = exitCode;
  }
}

export function parseArgs(argv) {
  const opts = { refs: [], timeout: 420, overwrite: false, check: false, help: false };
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
      case '--prompt-file': opts.promptFile = needValue(a, i); i++; break;
      case '--prompt': opts.prompt = needValue(a, i); i++; break;
      case '--out': opts.out = needValue(a, i); i++; break;
      case '--ref': opts.refs.push(needValue(a, i)); i++; break;
      case '--aspect': opts.aspect = needValue(a, i); i++; break;
      case '--timeout': {
        const n = Number(needValue(a, i)); i++;
        if (!Number.isFinite(n) || n <= 0) throw new Error('--timeout 必須是正數秒數');
        opts.timeout = n; break;
      }
      default: throw new Error(`不認得的參數：${a}`);
    }
  }
  if (opts.help || opts.check) return opts;
  if (!opts.prompt && !opts.promptFile) throw new Error('需要 --prompt 或 --prompt-file');
  if (opts.prompt && opts.promptFile) throw new Error('--prompt 與 --prompt-file 只能擇一');
  if (!opts.out) throw new Error('需要 --out');
  if (!IMAGE_EXT.has(extname(opts.out).toLowerCase())) throw new Error('--out 副檔名須為 .png、.jpg、.jpeg 或 .webp');
  if (opts.aspect && !ASPECTS.includes(opts.aspect)) throw new Error(`--aspect 只能是：${ASPECTS.join('、')}`);
  return opts;
}

export function buildInstruction(prompt, { aspect, refPath } = {}) {
  const lines = [
    refPath
      ? `Use the edit_image tool of the nanobanana extension exactly once on this file: ${refPath}`
      : 'Use the generate_image tool of the nanobanana extension exactly once to create ONE image (outputCount 1).',
    'Pass the whole PROMPT below to the tool. Do not retry, do not run shell commands, do not draw the image with code.',
  ];
  if (aspect) lines.push(`Aspect ratio: ${aspect}.`);
  lines.push(
    `If the tool is unavailable or fails, reply with "${UNAVAILABLE_MARKER}" followed by the reason and stop.`,
    '',
    'PROMPT:',
    String(prompt).trim(),
  );
  return lines.join('\n');
}

// prompt 走 stdin，命令列只有固定參數，不怕引號與 shell 特殊字元。只預先允許生圖與改圖兩個工具。
export const CLI_ARGS = [
  '--allowed-tools', 'generate_image', '--allowed-tools', 'edit_image',
  '--allowed-mcp-server-names', EXTENSION,
  '-e', EXTENSION,
  '-o', 'json',
  '-p', 'Follow the instructions given on stdin.',
];

export function runGemini(args, { input, timeoutMs, cwd, env = process.env } = {}) {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? ['gemini', ...args.map(quoteForCmd)].join(' ') : 'gemini';
  return spawnSync(cmd, isWin ? [] : args, {
    shell: isWin, input, cwd, env, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true,
  });
}

export function extensionDir(env = process.env) {
  return env.GEMINI_IMAGE_EXT_DIR
    ? resolve(env.GEMINI_IMAGE_EXT_DIR)
    : join(homedir(), '.gemini', 'extensions', EXTENSION);
}

export function checkGemini(env = process.env, run = runGemini) {
  const v = run(['--version'], { timeoutMs: 60000, env });
  if (v.error || v.status !== 0) {
    return { ok: false, reason: '找不到 gemini 指令。安裝：npm install -g @google/gemini-cli' };
  }
  const version = (v.stdout || '').trim();
  const manifest = join(extensionDir(env), 'gemini-extension.json');
  if (!existsSync(manifest)) {
    return { ok: false, version, reason: `Gemini CLI 沒裝 ${EXTENSION} 擴充功能。同意付費使用後安裝：gemini extensions install ${EXTENSION_URL}` };
  }
  if (!env.NANOBANANA_API_KEY && !env.GEMINI_API_KEY) {
    return { ok: false, version, reason: '沒有 Gemini API Key。請使用者自己把付費 Key 設成環境變數 NANOBANANA_API_KEY' };
  }
  let extension = '未知（需確認）';
  try { extension = JSON.parse(readFileSync(manifest, 'utf8')).version || extension; } catch { /* 保留未知 */ }
  return { ok: true, version, extension, model: env.NANOBANANA_MODEL || '擴充功能預設', paid: true };
}

// 生成一張圖並寫到 out（副檔名依實際格式校正）。呼叫前先跑 checkGemini()。
export function generateImage({ prompt, out, refs = [], aspect, timeout = 420, overwrite = false, env = process.env, run = runGemini }) {
  if (!prompt || !String(prompt).trim()) throw new GenerationError(EXIT.USAGE, 'prompt 是空的');
  for (const ref of refs) {
    if (!existsSync(ref)) throw new GenerationError(EXIT.USAGE, `找不到參考圖：${ref}`);
  }
  if (existsSync(resolve(out)) && !overwrite) {
    throw new GenerationError(EXIT.USAGE, `輸出檔已存在：${resolve(out)}（要覆寫請加 --overwrite，或改檔名加版號）`);
  }
  // 用「生成失敗」而不是參數錯誤：讓統一入口還能換到支援多張參考圖的途徑。
  if (refs.length > 1) throw new GenerationError(EXIT.GENERATION_FAILED, 'Gemini CLI（nanobanana）改圖只支援一張參考圖');

  const workDir = makeWorkDir('gemini-image', env);
  let succeeded = false;
  try {
    let refPath;
    if (refs.length) {
      mkdirSync(join(workDir, 'input'));
      refPath = join(workDir, 'input', `ref-1${extname(refs[0]).toLowerCase()}`);
      copyFileSync(refs[0], refPath);
    }
    const since = Date.now() - 2000;
    const r = run(CLI_ARGS, { input: buildInstruction(prompt, { aspect, refPath }), cwd: workDir, timeoutMs: timeout * 1000, env });
    if (r.error?.code === 'ETIMEDOUT') throw new GenerationError(EXIT.GENERATION_FAILED, `Gemini CLI 逾時（${timeout} 秒）`);
    const parsed = parseJsonOutput(r.stdout);
    const reply = String(parsed?.response || parsed?.error?.message || '');
    const hit = findNewImages([join(workDir, OUTPUT_DIR)], since)[0];
    if (!hit) {
      // CLI 的錯誤原因常在第一行、後面接整份說明，只取尾端會看不到。
      const lines = `${r.stderr || ''}${r.stdout || ''}`.split(/\r?\n/).filter(Boolean);
      const tail = reply || (lines.length > 8 ? [...lines.slice(0, 3), '…', ...lines.slice(-5)] : lines).join('\n');
      throw new GenerationError(EXIT.GENERATION_FAILED, `Gemini CLI 沒有產生圖檔（結束碼 ${r.status}）：\n${tail.slice(0, 800) || '（無輸出）'}`);
    }

    const buf = readFileSync(hit.path);
    const type = detectImageType(buf);
    if (!type) throw new GenerationError(EXIT.GENERATION_FAILED, `找到的檔案不是有效圖檔：${hit.path}`);
    const finalOut = resolve(outPathForType(out, type));
    mkdirSync(dirname(finalOut), { recursive: true });
    try {
      writeFileSync(finalOut, buf, { flag: overwrite ? 'w' : 'wx' });
    } catch (e) {
      throw new GenerationError(EXIT.USAGE, `無法寫入 ${finalOut}：${e.code === 'EEXIST' ? '檔案已存在' : e.message}`);
    }
    const size = imageSize(buf);
    succeeded = true;
    return {
      file: finalOut,
      format: type,
      bytes: statSync(finalOut).size,
      width: size?.width ?? null,
      height: size?.height ?? null,
      extAdjusted: finalOut !== resolve(out),
      model: env.NANOBANANA_MODEL || 'nanobanana 預設模型',
      geminiMessage: reply.slice(0, 500),
    };
  } catch (e) {
    if (e instanceof GenerationError) e.message += `\n暫存目錄已保留供排查：${workDir}`;
    throw e;
  } finally {
    if (succeeded) rmSync(workDir, { recursive: true, force: true });
  }
}

function fail(code, msg) {
  console.error(`錯誤：${msg}`);
  process.exit(code);
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    console.error(`錯誤：${e.message}\n\n${HELP}`);
    process.exit(EXIT.USAGE);
  }
  if (opts.help) {
    console.log(HELP);
    return;
  }

  const status = checkGemini();
  if (!status.ok) fail(EXIT.GEMINI_UNAVAILABLE, status.reason);
  console.log(`Gemini CLI：${status.version}｜${EXTENSION} ${status.extension}｜模型 ${status.model}｜付費途徑`);
  if (opts.check) return;

  let prompt = opts.prompt;
  if (opts.promptFile) {
    if (!existsSync(opts.promptFile)) fail(EXIT.USAGE, `找不到 prompt 檔：${opts.promptFile}`);
    prompt = readFileSync(opts.promptFile, 'utf8');
  }

  console.log(`生成中（最多 ${opts.timeout} 秒）…`);
  try {
    const result = generateImage({ ...opts, out: resolveOut(opts.out), prompt });
    console.log(JSON.stringify({ ok: true, ...result, geminiVersion: status.version }, null, 2));
  } catch (e) {
    fail(e.exitCode ?? EXIT.GENERATION_FAILED, e.message);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
