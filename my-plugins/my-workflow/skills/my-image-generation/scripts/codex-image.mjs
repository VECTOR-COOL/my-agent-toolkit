#!/usr/bin/env node
// 透過本機 Codex CLI 的內建生圖功能產生一張圖片，並驗證輸出是有效圖檔。
// 只用 Node 內建模組。失敗回非零碼：1 參數錯誤、2 Codex 不可用、3 生成失敗。

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectImageType, imageSize, makeWorkDir, preserveForDebug, resolveOut } from './image-utils.mjs';

export const EXIT = { OK: 0, USAGE: 1, CODEX_UNAVAILABLE: 2, GENERATION_FAILED: 3 };
export const UNAVAILABLE_MARKER = 'IMAGE_GENERATION_UNAVAILABLE';

const HELP = `用法：
  node codex-image.mjs --prompt-file <檔案> --out <輸出.png> [選項]
  node codex-image.mjs --prompt "<英文 prompt>" --out <輸出.png> [選項]

必要：
  --prompt-file <路徑>   prompt 文字檔（與 --prompt 擇一）
  --prompt <文字>        直接給 prompt（與 --prompt-file 擇一）
  --out <路徑>           輸出圖檔路徑（.png／.jpg／.webp）

選項：
  --ref <圖檔>           參考圖，可重複；會以 codex exec -i 附上
  --model <名稱>         指定 Codex 模型（預設用 Codex 設定）
  --timeout <秒>         逾時秒數，預設 600
  --overwrite            輸出檔已存在時允許覆寫（預設拒絕）
  --check                只檢查 Codex 是否安裝、登入與生圖功能，不生成
  -h, --help             顯示說明

結束碼：0 成功、1 參數錯誤、2 Codex 不可用、3 生成失敗`;

export function parseArgs(argv) {
  const opts = { refs: [], timeout: 600, overwrite: false, check: false, help: false };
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
      case '--model': opts.model = needValue(a, i); i++; break;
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
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(extname(opts.out).toLowerCase())) {
    throw new Error('--out 副檔名須為 .png、.jpg、.jpeg 或 .webp');
  }
  return opts;
}

export function buildInstruction(prompt, fileName) {
  return [
    'Use your built-in image generation tool to create exactly one image from the PROMPT below.',
    `Save the final image in the current working directory with the file name "${fileName}".`,
    'Do not draw, render or synthesize the image with code, scripts or other programs.',
    `If built-in image generation is unavailable, reply with only "${UNAVAILABLE_MARKER}" and stop.`,
    'After saving, reply with one short line confirming the file name.',
    '',
    'PROMPT:',
    prompt.trim(),
  ].join('\n');
}

// Windows 上 codex 是 npm 產生的 .cmd/.ps1，需經 shell 執行；手動加引號避免路徑空白被拆開。
export function quoteForCmd(arg) {
  if (arg.includes('"')) throw new Error(`參數不可包含雙引號：${arg}`);
  return /[\s&|<>^()%!]/.test(arg) ? `"${arg}"` : arg;
}

function runCodex(args, { input, timeoutMs, cwd } = {}) {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? ['codex', ...args.map(quoteForCmd)].join(' ') : 'codex';
  return spawnSync(cmd, isWin ? [] : args, {
    shell: isWin,
    input,
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
}

export function checkCodex() {
  const v = runCodex(['--version'], { timeoutMs: 30000 });
  if (v.error || v.status !== 0) {
    return { ok: false, reason: '找不到 codex 指令。請先安裝：npm install -g @openai/codex' };
  }
  const version = (v.stdout || '').trim();
  const login = runCodex(['login', 'status'], { timeoutMs: 30000 });
  const loginText = `${login.stdout || ''}${login.stderr || ''}`;
  if (login.status !== 0 || !/logged in/i.test(loginText)) {
    return { ok: false, version, reason: 'Codex 尚未登入。請使用者自己在終端機執行：codex login' };
  }
  const features = runCodex(['features', 'list'], { timeoutMs: 30000 });
  const line = (features.stdout || '').split(/\r?\n/).find((l) => /^image_generation\s/.test(l));
  if (line && /\bfalse\s*$/.test(line)) {
    return { ok: false, version, reason: 'Codex 的 image_generation 功能未啟用（codex features list 顯示 false）' };
  }
  return { ok: true, version, login: loginText.trim(), imageGeneration: line ? line.trim() : '未列出（需確認）' };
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

  const status = checkCodex();
  if (!status.ok) fail(EXIT.CODEX_UNAVAILABLE, status.reason);
  console.log(`Codex：${status.version}｜${status.login}｜image_generation：${status.imageGeneration}`);
  if (opts.check) return;

  let prompt = opts.prompt;
  if (opts.promptFile) {
    if (!existsSync(opts.promptFile)) fail(EXIT.USAGE, `找不到 prompt 檔：${opts.promptFile}`);
    prompt = readFileSync(opts.promptFile, 'utf8');
  }

  console.log(`生成中（最多 ${opts.timeout} 秒）…`);
  try {
    const result = generateImage({
      prompt, out: resolveOut(opts.out), refs: opts.refs, model: opts.model, timeout: opts.timeout, overwrite: opts.overwrite,
    });
    console.log(JSON.stringify({ ok: true, ...result, codexVersion: status.version }, null, 2));
  } catch (e) {
    fail(e.exitCode ?? EXIT.GENERATION_FAILED, e.message);
  }
}

export class GenerationError extends Error {
  constructor(exitCode, message) {
    super(message);
    this.exitCode = exitCode;
  }
}

// 生成一張圖並寫到 out。成功回傳 { file, format, bytes, width, height, codexMessage }；
// 失敗丟 GenerationError（exitCode 對應 EXIT）。不檢查 Codex 安裝與登入，呼叫前先跑 checkCodex()。
export function generateImage({ prompt, out, refs = [], model, timeout = 600, overwrite = false }) {
  if (!prompt || !String(prompt).trim()) throw new GenerationError(EXIT.USAGE, 'prompt 是空的');
  const outPath = resolve(out);
  if (existsSync(outPath) && !overwrite) {
    throw new GenerationError(EXIT.USAGE, `輸出檔已存在：${outPath}（要覆寫請加 --overwrite，或改檔名加版號）`);
  }
  for (const ref of refs) {
    if (!existsSync(ref)) throw new GenerationError(EXIT.USAGE, `找不到參考圖：${ref}`);
  }

  // 在獨立暫存目錄生成，避免 Codex 動到專案其他檔案；成功後再搬到輸出位置。
  // 一律用本機系統暫存：Codex 沙盒在 Google 雲端硬碟等虛擬磁碟上存不了圖（2026-12 實測）。
  // 成功就刪；失敗時搬到 MY_IMAGE_GEN_TMPDIR（有設時）保留供排查，路徑附在錯誤訊息裡。
  const workDir = makeWorkDir('codex-image', {});
  let succeeded = false;
  try {
    const fileName = basename(outPath);
    const lastMsgFile = join(workDir, 'last-message.txt');
    const args = [
      'exec', '--skip-git-repo-check', '-s', 'workspace-write', '--enable', 'image_generation',
      '-C', workDir, '-o', lastMsgFile,
    ];
    if (model) args.push('-m', model);
    for (const ref of refs) args.push('-i', resolve(ref));
    args.push('-');

    const run = runCodex(args, { input: buildInstruction(prompt, fileName), timeoutMs: timeout * 1000 });
    const lastMsg = existsSync(lastMsgFile) ? readFileSync(lastMsgFile, 'utf8').trim() : '';
    const generated = join(workDir, fileName);

    if (run.error?.code === 'ETIMEDOUT') throw new GenerationError(EXIT.GENERATION_FAILED, `Codex 逾時（${timeout} 秒）`);
    if (lastMsg.includes(UNAVAILABLE_MARKER)) {
      throw new GenerationError(EXIT.GENERATION_FAILED, 'Codex 回報目前無法使用內建生圖功能（帳號方案、模型或地區限制，需確認）');
    }
    if (!existsSync(generated)) {
      const tail = `${run.stderr || ''}`.split(/\r?\n/).filter(Boolean).slice(-8).join('\n');
      throw new GenerationError(EXIT.GENERATION_FAILED,
        `沒有產生 ${fileName}。Codex 結束碼 ${run.status}。\n最後訊息：${lastMsg || '（無）'}\n錯誤輸出末段：\n${tail}`);
    }

    const buf = readFileSync(generated);
    const type = detectImageType(buf);
    if (!type) throw new GenerationError(EXIT.GENERATION_FAILED, `產生的 ${fileName} 不是有效圖檔`);

    mkdirSync(dirname(outPath), { recursive: true });
    // 跨磁碟時 rename 會失敗，所以用寫入；未加 overwrite 時用 'wx'，生成期間若有人建立同名檔也不會被覆寫。
    try {
      writeFileSync(outPath, buf, { flag: overwrite ? 'w' : 'wx' });
    } catch (e) {
      throw new GenerationError(EXIT.USAGE, `無法寫入 ${outPath}：${e.code === 'EEXIST' ? '檔案已存在' : e.message}`);
    }
    const size = imageSize(buf);
    succeeded = true;
    return {
      file: outPath,
      format: type,
      bytes: statSync(outPath).size,
      width: size?.width ?? null,
      height: size?.height ?? null,
      codexMessage: lastMsg,
    };
  } catch (e) {
    if (e instanceof GenerationError) e.message += `\n暫存目錄已保留供排查：${preserveForDebug(workDir)}`;
    throw e;
  } finally {
    if (succeeded) rmSync(workDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
