#!/usr/bin/env node
// 透過本機 Antigravity CLI（agy）的生圖子代理產生一張圖片，找回圖檔並驗證後存到指定位置。
// 只用 Node 內建模組。失敗回非零碼：1 參數錯誤、2 agy 不可用、3 生成失敗。
//
// 為什麼要封裝：agy 主代理沒有生圖工具，只能把工作派給「非同步」的 image-generator 子代理；
// 子代理把圖存成 JPG 放在 agy 自己的對話目錄（brain），不寫進工作目錄，而且主代理常在子代理完成前就結束這一輪。
// 所以這支腳本：送出任務 → 到 brain 找本次新產生的圖 → 沒有就再等一下 → 仍沒有就接續同一段對話催一次 → 複製出來。

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectImageType, extForType, imageSize, makeWorkDir, resolveOut } from './image-utils.mjs';

export const EXIT = { OK: 0, USAGE: 1, AGY_UNAVAILABLE: 2, GENERATION_FAILED: 3 };
export const UNAVAILABLE_MARKER = 'IMAGE_GENERATION_UNAVAILABLE';
export const PATH_MARKER = 'IMAGE_PATH:';
export const ASPECTS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9'];
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const HELP = `用法：
  node agy-image.mjs --prompt-file <檔案> --out <輸出.jpg> [選項]
  node agy-image.mjs --prompt "<英文 prompt>" --out <輸出.jpg> [選項]

必要：
  --prompt-file <路徑>   prompt 文字檔（與 --prompt 擇一）
  --prompt <文字>        直接給 prompt（與 --prompt-file 擇一）
  --out <路徑>           輸出圖檔路徑。agy 實際產出多為 JPEG；副檔名和實際格式不符時會自動改成正確副檔名並在結果標示

選項：
  --aspect <比例>        ${ASPECTS.join('、')}（寫進給子代理的指示）
  --ref <圖檔>           參考圖，可重複；會複製進工作目錄並請子代理據此修改或延伸（未實測，需確認）
  --model <名稱>         agy 主代理模型（agy models 列出的 ID）；不確定就不要加
  --timeout <秒>         單輪逾時，預設 420
  --wait <秒>            主代理結束後，在對話目錄等子代理存圖的秒數，預設 90
  --no-follow-up         找不到圖時不接續對話再催一次
  --overwrite            輸出檔已存在時允許覆寫（預設拒絕）
  --check                只檢查 agy 是否找得到、能否連線列出模型，不生成
  -h, --help             顯示說明

環境變數：
  AGY_BIN                agy 執行檔路徑（預設找 PATH，再找 ~/.gemini/bin/agy）
  AGY_BRAIN_DIR          agy 對話目錄（預設 ~/.gemini/antigravity-cli/brain）
  MY_IMAGE_GEN_TMPDIR    暫存根目錄（預設系統暫存）

結束碼：0 成功、1 參數錯誤、2 agy 不可用、3 生成失敗`;

export function parseArgs(argv) {
  const opts = { refs: [], timeout: 420, wait: 90, followUp: true, overwrite: false, check: false, help: false };
  const needValue = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${flag} 需要一個值`);
    return argv[i + 1];
  };
  const positive = (flag, v, allowZero = false) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) throw new Error(`${flag} 必須是${allowZero ? '非負' : '正'}數秒數`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h':
      case '--help': opts.help = true; break;
      case '--check': opts.check = true; break;
      case '--overwrite': opts.overwrite = true; break;
      case '--no-follow-up': opts.followUp = false; break;
      case '--prompt-file': opts.promptFile = needValue(a, i); i++; break;
      case '--prompt': opts.prompt = needValue(a, i); i++; break;
      case '--out': opts.out = needValue(a, i); i++; break;
      case '--ref': opts.refs.push(needValue(a, i)); i++; break;
      case '--model': opts.model = needValue(a, i); i++; break;
      case '--aspect': opts.aspect = needValue(a, i); i++; break;
      case '--timeout': opts.timeout = positive(a, needValue(a, i)); i++; break;
      case '--wait': opts.wait = positive(a, needValue(a, i), true); i++; break;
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

export function buildInstruction(prompt, { aspect, refNames = [] } = {}) {
  const lines = [
    'Create exactly ONE image from the PROMPT below by invoking the built-in "image-generator" subagent.',
    'The subagent runs asynchronously: after invoking it, WAIT for its reply before you finish. Do not end your turn until the image file exists.',
    'Do not draw, render or synthesize the image with code, scripts or other programs. Do not run shell commands.',
  ];
  if (aspect) lines.push(`Aspect ratio: ${aspect}.`);
  if (refNames.length) {
    lines.push(`Reference images in the current working directory (pass their absolute paths to the subagent and base the result on them): ${refNames.join(', ')}.`);
  }
  lines.push(
    `When the image is saved, reply with one line: "${PATH_MARKER} <absolute path of the saved image file>".`,
    `If image generation is unavailable, reply with only "${UNAVAILABLE_MARKER}" and stop.`,
    '',
    'PROMPT:',
    String(prompt).trim(),
  );
  return lines.join('\n');
}

export function followUpInstruction() {
  return [
    'The image file has not been found yet.',
    'If the image-generator subagent is still running, wait for it; if it failed or was never started, invoke it again with the same PROMPT.',
    `Reply with "${PATH_MARKER} <absolute path>" only after the file really exists. Do not run shell commands.`,
  ].join('\n');
}

// agy --output-format json 的輸出前面可能夾雜記錄行；取最後一個能解析的 JSON 物件。
export function parseAgyOutput(text) {
  const s = String(text || '');
  for (let start = s.indexOf('{'); start !== -1; start = s.indexOf('{', start + 1)) {
    const end = s.lastIndexOf('}');
    if (end <= start) break;
    try {
      const obj = JSON.parse(s.slice(start, end + 1));
      if (obj && typeof obj === 'object') return obj;
    } catch {
      // 繼續找下一個起點
    }
  }
  return null;
}

// 從回覆抓「IMAGE_PATH: <路徑>」，也接受 Markdown 連結裡的 file:/// 網址。
export function extractImagePaths(response) {
  const out = [];
  const text = String(response || '');
  const re = new RegExp(`${PATH_MARKER}\\s*\`?([^\\n\`]+?)\`?\\s*$`, 'gm');
  for (const m of text.matchAll(re)) out.push(m[1].trim());
  for (const m of text.matchAll(/file:\/\/\/([^)\s]+\.(?:png|jpe?g|webp))/gi)) {
    try { out.push(decodeURIComponent(m[1])); } catch { out.push(m[1]); }
  }
  return [...new Set(out)];
}

// 列出 dirs 內（不含子目錄）修改時間 >= since 的圖檔，新的在前。
export function findNewImages(dirs, since, { fs = { existsSync, readdirSync, statSync } } = {}) {
  const found = [];
  for (const dir of dirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!IMAGE_EXT.has(extname(name).toLowerCase())) continue;
      const p = join(dir, name);
      const st = fs.statSync(p);
      if (st.isFile() && st.mtimeMs >= since) found.push({ path: p, mtimeMs: st.mtimeMs });
    }
  }
  return found.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

// 本次對話目錄優先；再找本次開始後有變動的其他對話目錄（子代理可能用自己的對話）。
export function candidateDirs(brainRoot, conversationId, since, workDir, { fs = { existsSync, readdirSync, statSync } } = {}) {
  const dirs = [workDir];
  if (conversationId) dirs.push(join(brainRoot, conversationId));
  if (fs.existsSync(brainRoot)) {
    for (const name of fs.readdirSync(brainRoot)) {
      const p = join(brainRoot, name);
      if (name === conversationId) continue;
      const st = fs.statSync(p);
      if (st.isDirectory() && st.mtimeMs >= since) dirs.push(p);
    }
  }
  return dirs;
}

// 輸出副檔名要跟實際格式一致；不一致就換成正確副檔名。
export function outPathForType(out, type) {
  const want = extForType(type);
  const ext = extname(out).toLowerCase();
  const same = (ext === '.jpeg' ? 'jpg' : ext.slice(1)) === want;
  return same ? out : out.slice(0, out.length - extname(out).length) + `.${want}`;
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function findAgy(env = process.env) {
  if (env.AGY_BIN) return existsSync(env.AGY_BIN) ? env.AGY_BIN : null;
  const isWin = process.platform === 'win32';
  const which = spawnSync(isWin ? 'where' : 'which', ['agy'], { encoding: 'utf8', windowsHide: true });
  if (which.status === 0) {
    const hit = which.stdout.split(/\r?\n/).map((l) => l.trim()).find((l) => l && (!isWin || /\.exe$/i.test(l)));
    if (hit) return hit;
  }
  const fallback = join(homedir(), '.gemini', 'bin', isWin ? 'agy.exe' : 'agy');
  return existsSync(fallback) ? fallback : null;
}

export function brainRoot(env = process.env) {
  return env.AGY_BRAIN_DIR ? resolve(env.AGY_BRAIN_DIR) : join(homedir(), '.gemini', 'antigravity-cli', 'brain');
}

function runAgy(bin, args, { cwd, timeoutMs } = {}) {
  // agy 是原生執行檔，不經 shell，參數不用另外加引號。
  return spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
}

export function checkAgy(env = process.env) {
  const bin = findAgy(env);
  if (!bin) {
    return { ok: false, reason: '找不到 agy。請先安裝 Antigravity 並確認 ~/.gemini/bin/agy 存在，或設 AGY_BIN 指到執行檔' };
  }
  let version = '未知（需確認）';
  const vfile = join(dirname(bin), 'agy.version.json');
  if (existsSync(vfile)) {
    try { version = JSON.parse(readFileSync(vfile, 'utf8')).version || version; } catch { /* 保留未知 */ }
  }
  const models = runAgy(bin, ['models'], { timeoutMs: 90000 });
  const lines = `${models.stdout || ''}`.split(/\r?\n/).filter((l) => l.includes('\t'));
  if (models.error || models.status !== 0 || lines.length === 0) {
    const tail = `${models.stderr || ''}${models.stdout || ''}`.split(/\r?\n/).filter(Boolean).slice(-4).join(' | ');
    return { ok: false, bin, version, reason: `agy 無法列出模型（可能未登入或連線失敗）：${tail || `結束碼 ${models.status}`}。請使用者自己開 Antigravity 或在終端機執行 agy 完成登入` };
  }
  return { ok: true, bin, version, models: lines.length };
}

export class GenerationError extends Error {
  constructor(exitCode, message) {
    super(message);
    this.exitCode = exitCode;
  }
}

function runTurn(bin, { prompt, cwd, timeout, model, conversationId }) {
  const args = [];
  if (conversationId) args.push('--conversation', conversationId);
  args.push('-p', prompt, '--mode', 'accept-edits', '--print-timeout', `${timeout}s`, '--output-format', 'json');
  if (model) args.push('--model', model);
  const run = runAgy(bin, args, { cwd, timeoutMs: (timeout + 60) * 1000 });
  const parsed = parseAgyOutput(run.stdout) || parseAgyOutput(`${run.stdout || ''}${run.stderr || ''}`);
  return { run, parsed };
}

// 生成一張圖並寫到 out（副檔名依實際格式校正）。呼叫前先跑 checkAgy() 取得 bin。
export function generateImage({ prompt, out, refs = [], aspect, model, timeout = 420, wait = 90, followUp = true, overwrite = false, bin, env = process.env }) {
  if (!prompt || !String(prompt).trim()) throw new GenerationError(EXIT.USAGE, 'prompt 是空的');
  if (!bin) throw new GenerationError(EXIT.AGY_UNAVAILABLE, '沒有 agy 執行檔路徑（先跑 checkAgy）');
  for (const ref of refs) {
    if (!existsSync(ref)) throw new GenerationError(EXIT.USAGE, `找不到參考圖：${ref}`);
  }
  if (existsSync(resolve(out)) && !overwrite) {
    throw new GenerationError(EXIT.USAGE, `輸出檔已存在：${resolve(out)}（要覆寫請加 --overwrite，或改檔名加版號）`);
  }

  const workDir = makeWorkDir('agy-image', env);
  const brain = brainRoot(env);
  let succeeded = false;
  try {
    // 參考圖放子資料夾，找新圖時只掃工作目錄第一層，才不會把參考圖誤當成品。
    if (refs.length) mkdirSync(join(workDir, 'refs'));
    const refNames = refs.map((r, i) => {
      const name = `refs/ref-${i + 1}${extname(r).toLowerCase()}`;
      copyFileSync(r, join(workDir, name));
      return name;
    });
    const since = Date.now() - 2000;
    const turns = [];

    const locate = (conversationId, response) => {
      const fromReply = extractImagePaths(response)
        .filter((p) => existsSync(p) && statSync(p).mtimeMs >= since)
        .map((p) => ({ path: p, mtimeMs: statSync(p).mtimeMs }));
      if (fromReply.length) return fromReply[0];
      return findNewImages(candidateDirs(brain, conversationId, since, workDir), since)[0] || null;
    };

    let { run, parsed } = runTurn(bin, { prompt: buildInstruction(prompt, { aspect, refNames }), cwd: workDir, timeout, model });
    turns.push({ status: parsed?.status ?? null, seconds: parsed?.duration_seconds ?? null, tokens: parsed?.usage?.total_tokens ?? null });
    if (run.error?.code === 'ETIMEDOUT') throw new GenerationError(EXIT.GENERATION_FAILED, `agy 逾時（${timeout} 秒）`);
    if (!parsed) {
      const tail = `${run.stderr || ''}${run.stdout || ''}`.split(/\r?\n/).filter(Boolean).slice(-8).join('\n');
      throw new GenerationError(EXIT.GENERATION_FAILED, `agy 沒有回傳可解析的 JSON（結束碼 ${run.status}）。輸出末段：\n${tail}`);
    }
    const conversationId = parsed.conversation_id || null;
    let response = parsed.response || '';
    if (response.includes(UNAVAILABLE_MARKER)) {
      throw new GenerationError(EXIT.GENERATION_FAILED, 'agy 回報目前無法使用生圖（帳號方案、模型或地區限制，需確認）');
    }

    let hit = locate(conversationId, response);
    // 子代理常在主代理結束後才存好圖：先在對話目錄等一下。
    for (let waited = 0; !hit && waited < wait; waited += 5) {
      sleepMs(5000);
      hit = locate(conversationId, response);
    }
    // 還是沒有：接續同一段對話催一次。
    if (!hit && followUp && conversationId) {
      ({ run, parsed } = runTurn(bin, { prompt: followUpInstruction(), cwd: workDir, timeout, model, conversationId }));
      turns.push({ status: parsed?.status ?? null, seconds: parsed?.duration_seconds ?? null, tokens: parsed?.usage?.total_tokens ?? null });
      response = parsed?.response || '';
      hit = locate(conversationId, response);
      for (let waited = 0; !hit && waited < wait; waited += 5) {
        sleepMs(5000);
        hit = locate(conversationId, response);
      }
    }
    if (!hit) {
      throw new GenerationError(EXIT.GENERATION_FAILED,
        `agy 沒有產生圖檔（對話 ${conversationId || '未知'}，${turns.length} 輪）。最後回覆：\n${String(response).slice(0, 800) || '（無）'}`);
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
      source: hit.path,
      conversationId,
      turns,
      agyMessage: String(response).slice(0, 500),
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

  const status = checkAgy();
  if (!status.ok) fail(EXIT.AGY_UNAVAILABLE, status.reason);
  console.log(`agy：${status.version}｜${status.bin}｜可用模型 ${status.models} 個`);
  if (opts.check) return;

  let prompt = opts.prompt;
  if (opts.promptFile) {
    if (!existsSync(opts.promptFile)) fail(EXIT.USAGE, `找不到 prompt 檔：${opts.promptFile}`);
    prompt = readFileSync(opts.promptFile, 'utf8');
  }

  console.log(`生成中（每輪最多 ${opts.timeout} 秒，另等子代理 ${opts.wait} 秒）…`);
  try {
    const result = generateImage({ ...opts, out: resolveOut(opts.out), prompt, bin: status.bin });
    console.log(JSON.stringify({ ok: true, ...result, agyVersion: status.version }, null, 2));
  } catch (e) {
    fail(e.exitCode ?? EXIT.GENERATION_FAILED, e.message);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
