#!/usr/bin/env node
// 從下載資料夾收取網頁途徑剛下載的圖片：依時間找新檔、等下載完成、用檔頭判斷格式，
// 以正確副檔名「複製」到輸出資料夾。不刪除、不移動下載資料夾裡的原檔，不覆寫既有檔。
// 結束碼：0 成功、1 參數錯誤、4 等不到圖片。

import {
  closeSync, constants, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectImageType, extForType, imageSize, isSafeBaseName, nextFreePath } from './image-utils.mjs';

export const EXIT = { OK: 0, USAGE: 1, NOT_FOUND: 4 };
// 瀏覽器下載中的暫存副檔名；完成前不碰。
const IN_PROGRESS = ['.crdownload', '.part', '.download', '.partial'];
// 檔案系統時間精度與時鐘誤差的容忍值。
const SINCE_TOLERANCE_MS = 2000;

const HELP = `用法：
  node collect-download.mjs --now
      印出目前時間（毫秒）。點下載「之前」先跑這個，記下數字給 --since。

  node collect-download.mjs --since <毫秒或 ISO 時間> --name <檔名主體> [選項]
      收取 since 之後下載完成的圖片，複製到輸出資料夾。

必要：
  --since <時間>     點下載前記下的時間（--now 的輸出，或 ISO 字串）
  --name <主體>      輸出檔名主體，只能小寫英數與連字號，例如 2026-11-18-wfh-cover
                     副檔名依實際格式自動決定；已存在就加 -v2、-v3…

選項：
  --out-dir <路徑>   輸出資料夾，預設 ./generated-images
  --dir <路徑>       下載資料夾，預設 <使用者家目錄>/Downloads
  --count <數量>     要收幾張，預設 1
  --wait <秒>        最多等幾秒，預設 60
  -h, --help         顯示說明

結束碼：0 成功、1 參數錯誤、4 等不到圖片`;

export function parseSince(value) {
  if (/^\d{10,}$/.test(value)) return Number(value);
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new Error(`--since 不是有效時間：${value}`);
  return t;
}

export function parseArgs(argv) {
  const opts = { outDir: 'generated-images', dir: join(homedir(), 'Downloads'), count: 1, wait: 60 };
  const val = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${flag} 需要一個值`);
    return argv[i + 1];
  };
  const posInt = (flag, v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new Error(`${flag} 必須是正整數`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h': case '--help': opts.help = true; break;
      case '--now': opts.now = true; break;
      case '--since': opts.since = parseSince(val(a, i)); i++; break;
      case '--name': opts.name = val(a, i); i++; break;
      case '--out-dir': opts.outDir = val(a, i); i++; break;
      case '--dir': opts.dir = val(a, i); i++; break;
      case '--count': opts.count = posInt(a, val(a, i)); i++; break;
      case '--wait': opts.wait = posInt(a, val(a, i)); i++; break;
      default: throw new Error(`不認得的參數：${a}`);
    }
  }
  if (opts.help || opts.now) return opts;
  if (opts.since === undefined) throw new Error('需要 --since（點下載前先跑 --now 記下時間）');
  if (!opts.name) throw new Error('需要 --name');
  if (!isSafeBaseName(opts.name)) throw new Error('--name 只能用小寫英數與連字號，且以英數開頭');
  return opts;
}

function readHead(path, bytes) {
  let fd;
  try {
    fd = openSync(path, 'r');
    const buf = Buffer.alloc(bytes);
    const n = readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// 列出 since 之後出現、已下載完成且檔頭是圖片的檔案，依修改時間由舊到新。
export function findCandidates(dir, since) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const lower = name.toLowerCase();
    if (IN_PROGRESS.some((ext) => lower.endsWith(ext))) continue;
    const path = join(dir, name);
    let st;
    try { st = statSync(path); } catch { continue; }
    if (!st.isFile() || st.size === 0) continue;
    if (st.mtimeMs < since - SINCE_TOLERANCE_MS) continue;
    // 只讀檔頭：下載資料夾常有很大的檔案（影片、安裝檔），不能整檔讀進記憶體。
    const type = detectImageType(readHead(path, 64));
    if (!type) continue;
    out.push({ path, name, size: st.size, mtimeMs: st.mtimeMs, type });
  }
  return out.sort((a, b) => a.mtimeMs - b.mtimeMs);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 輪詢直到找到 count 個大小連續兩次不變的檔案（代表寫入完成）。
export async function waitForDownloads({ dir, since, count, waitSec, intervalMs = 1000 }) {
  const deadline = Date.now() + waitSec * 1000;
  let prev = new Map();
  while (true) {
    const found = findCandidates(dir, since);
    const stable = found.filter((f) => prev.get(f.path) === f.size);
    if (stable.length >= count) return stable.slice(0, count);
    if (Date.now() >= deadline) return null;
    prev = new Map(found.map((f) => [f.path, f.size]));
    await sleep(intervalMs);
  }
}

export function copyToOutput(file, outDir, base) {
  mkdirSync(outDir, { recursive: true });
  const buf = readFileSync(file.path);
  const type = detectImageType(buf);
  if (!type) throw new Error(`${file.name} 不是有效圖檔`);
  const dest = nextFreePath(outDir, base, extForType(type));
  copyFileSync(file.path, dest, constants.COPYFILE_EXCL);
  const size = imageSize(buf);
  return {
    source: file.path,
    file: dest,
    format: type,
    bytes: buf.length,
    width: size?.width ?? null,
    height: size?.height ?? null,
  };
}

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    console.error(`錯誤：${e.message}\n\n${HELP}`);
    process.exit(EXIT.USAGE);
  }
  if (opts.help) { console.log(HELP); return; }
  if (opts.now) { console.log(Date.now()); return; }

  const dir = resolve(opts.dir);
  if (!existsSync(dir)) {
    console.error(`錯誤：找不到下載資料夾：${dir}（用 --dir 指定）`);
    process.exit(EXIT.USAGE);
  }

  const files = await waitForDownloads({ dir, since: opts.since, count: opts.count, waitSec: opts.wait });
  if (!files) {
    console.error(`錯誤：${opts.wait} 秒內在 ${dir} 找不到 ${opts.count} 張新下載的圖片。確認是否真的按了下載、下載是否被瀏覽器擋住，或用 --dir 指定其他下載資料夾。`);
    process.exit(EXIT.NOT_FOUND);
  }

  const results = files.map((f) => copyToOutput(f, resolve(opts.outDir), opts.name));
  console.log(JSON.stringify({ ok: true, note: '下載資料夾的原檔未刪除', results }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
