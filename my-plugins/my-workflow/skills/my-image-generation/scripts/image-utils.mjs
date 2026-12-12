// 本 skill 腳本共用的圖檔工具：依檔頭判斷格式、讀寬高、找不重複的檔名、建暫存目錄。只用 Node 內建模組。

import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

// 暫存根目錄：環境變數 MY_IMAGE_GEN_TMPDIR 有設就用它（例如團隊共用雲端硬碟），否則用系統暫存。
export const TMP_ENV = 'MY_IMAGE_GEN_TMPDIR';
// 媒體庫：環境變數 MY_IMAGE_GEN_LIBRARY 有設時，--out 只給檔名就存進這裡。
export const LIBRARY_ENV = 'MY_IMAGE_GEN_LIBRARY';

// --out 只有檔名（沒有資料夾）且設了媒體庫 → 放進媒體庫；其他情況照原樣。
export function resolveOut(out, env = process.env) {
  const lib = env[LIBRARY_ENV] && String(env[LIBRARY_ENV]).trim();
  const bare = basename(out) === out;
  return lib && bare ? join(resolve(lib), out) : out;
}

// 失敗時把本機暫存搬到共用暫存根目錄（有設且不同時），方便其他人一起排查；回傳最後的位置。
export function preserveForDebug(localDir, env = process.env) {
  const root = workRoot(env);
  if (resolve(dirname(localDir)) === resolve(root)) return localDir;
  try {
    mkdirSync(root, { recursive: true });
    const dest = join(root, basename(localDir));
    cpSync(localDir, dest, { recursive: true });
    rmSync(localDir, { recursive: true, force: true });
    return dest;
  } catch {
    return localDir;
  }
}

export function workRoot(env = process.env) {
  const custom = env[TMP_ENV] && String(env[TMP_ENV]).trim();
  return custom ? resolve(custom) : tmpdir();
}

// 在暫存根目錄下建一個本次專用的工作目錄，例如 <根>/agy-image-AbC123。
export function makeWorkDir(prefix, env = process.env) {
  const root = workRoot(env);
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, `${prefix}-`));
}

const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };

// 依檔頭判斷圖片格式；不是支援的圖片回 null。
export function detectImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export function extForType(type) {
  return EXT[type] ?? null;
}

// 讀圖片寬高；讀不出來回 null（不丟例外，讓呼叫端照常輸出其他資訊）。
export function imageSize(buf) {
  try {
    const type = detectImageType(buf);
    if (type === 'png') {
      if (buf.length < 24) return null;
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (type === 'jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        // SOF0～SOF15（排除 DHT 0xC4、JPG 0xC8、DAC 0xCC）帶有影像尺寸。
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
        }
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
      return null;
    }
    if (type === 'webp') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8X' && buf.length >= 30) {
        return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      }
      if (chunk === 'VP8 ' && buf.length >= 30) {
        return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      }
      if (chunk === 'VP8L' && buf.length >= 25) {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
    }
  } catch {
    // 檔案截斷等情況：當作讀不出尺寸。
  }
  return null;
}

// 回傳 dir 下不存在的檔案路徑：<base>.<ext>，已存在就依序試 <base>-v2.<ext>、-v3…
export function nextFreePath(dir, base, ext, exists = existsSync) {
  const first = join(dir, `${base}.${ext}`);
  if (!exists(first)) return first;
  for (let v = 2; v < 1000; v++) {
    const p = join(dir, `${base}-v${v}.${ext}`);
    if (!exists(p)) return p;
  }
  throw new Error(`找不到可用的檔名：${base}（已到 v999）`);
}

// 檔名主體只允許小寫英數與連字號，避免路徑穿越或奇怪字元。
export function isSafeBaseName(name) {
  return /^[a-z0-9][a-z0-9-]{0,99}$/.test(name);
}
