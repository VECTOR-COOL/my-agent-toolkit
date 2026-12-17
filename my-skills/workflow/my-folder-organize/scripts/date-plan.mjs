#!/usr/bin/env node
// 依日期歸檔：把散落的照片、影片、截圖、掃描件排進「年／年-月」。只寫新計畫，不搬移。
// 日期依序取 JPEG EXIF 拍攝時間 → 檔名中的日期 → 修改日，每筆記錄採用的來源。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkPath, isProjectMarker } from './paths.mjs';

const HELP = `用法：node date-plan.mjs <來源目錄> --out <新計畫.json> [選項]

把來源目錄中的檔案依日期排進 <目標>/YYYY/YYYY-MM/，保留原檔名。只產生計畫，執行前用 move-plan.mjs 預演。

選項：
  --to <相對路徑>       目標資料夾，相對於來源（預設 .，即原地歸檔）
  --by <year|month|day> 歸檔粒度（預設 month）：YYYY/、YYYY/YYYY-MM/、YYYY/YYYY-MM-DD/
  --ext <.jpg,.png,...> 只處理這些副檔名（預設照片、影片與截圖常見格式）
  --recursive           連子資料夾一起處理（略過程式專案、網頁存檔、垃圾桶、待確認、_整理紀錄）
  --no-mtime            檔名與 EXIF 都沒有日期時跳過，不用修改日
  -h, --help            顯示說明

結束碼：0 成功、1 執行失敗、2 參數錯誤`;

const MEDIA = ['.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.gif', '.tif', '.tiff', '.bmp',
  '.raw', '.cr2', '.cr3', '.nef', '.arw', '.dng', '.mp4', '.mov', '.m4v', '.3gp', '.avi', '.mkv'];
const SKIP_DIRS = new Set(['垃圾桶', '待確認', '_整理紀錄', '__macosx', '.git', 'node_modules']);
const SENSITIVE = /password|passwd|密碼|帳密|帳號|私鑰|金鑰|credential|secret|token|api[_-]?key|身分證|護照|^\.env/i;
const JUNK = /^(?:thumbs\.db|ehthumbs\.db|\.ds_store|desktop\.ini)$|^~\$|\.tmp$/i;

export function parseArgs(argv) {
  const o = { to: '.', by: 'month', ext: MEDIA, recursive: false, mtime: true };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(a + ' 需要參數值');
      return argv[++i];
    };
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '--out') o.out = next();
    else if (a === '--to') o.to = next();
    else if (a === '--by') o.by = next();
    else if (a === '--ext') o.ext = next().split(',').map(x => x.trim().toLowerCase()).filter(Boolean).map(x => (x.startsWith('.') ? x : '.' + x));
    else if (a === '--recursive') o.recursive = true;
    else if (a === '--no-mtime') o.mtime = false;
    else if (a.startsWith('-')) throw new Error('未知選項：' + a);
    else pos.push(a);
  }
  if (o.help) return o;
  if (pos.length !== 1) throw new Error('請指定一個來源目錄');
  if (!o.out) throw new Error('請用 --out 指定計畫檔');
  if (!['year', 'month', 'day'].includes(o.by)) throw new Error('--by 只能是 year、month 或 day');
  if (!o.ext.length) throw new Error('--ext 不可為空');
  if (path.isAbsolute(o.to) || o.to.split(/[\\/]/).includes('..')) throw new Error('--to 必須是來源內的相對路徑');
  o.root = pos[0];
  return o;
}

function validDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1990 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const pad = n => String(n).padStart(2, '0');
const fmt = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

// 檔名中的 YYYYMMDD、YYYY-MM-DD、YYYY_MM_DD、YYYY.MM.DD；前後不可緊接數字。
export function dateFromName(name) {
  const re = /(?<!\d)((?:19|20)\d{2})([-_.]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?!\d)/g;
  for (const m of name.matchAll(re)) {
    const [y, mo, d] = [Number(m[1]), Number(m[3]), Number(m[4])];
    if (validDate(y, mo, d)) return fmt(y, mo, d);
  }
  return null;
}

// 只解析 JPEG 的 APP1 Exif，取 DateTimeOriginal（無則 IFD0 DateTime）。任何異常都回 null。
export function exifDate(buf) {
  try {
    if (buf.length < 4 || buf.readUInt16BE(0) !== 0xffd8) return null;
    let p = 2;
    while (p + 4 <= buf.length) {
      if (buf[p] !== 0xff) return null;
      const marker = buf[p + 1];
      if (marker === 0xda || marker === 0xd9) return null;
      const len = buf.readUInt16BE(p + 2);
      if (marker === 0xe1 && buf.toString('latin1', p + 4, p + 10) === 'Exif\0\0') {
        return tiffDate(buf.subarray(p + 10, Math.min(buf.length, p + 2 + len)));
      }
      p += 2 + len;
    }
  } catch {
    // 損毀或截斷的 EXIF 一律當作沒有。
  }
  return null;
}

function tiffDate(t) {
  const order = t.toString('latin1', 0, 2);
  if (order !== 'II' && order !== 'MM') return null;
  const le = order === 'II';
  const u16 = o => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = o => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const entries = ifd => {
    const out = new Map();
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      out.set(u16(e), { type: u16(e + 2), count: u32(e + 4), value: u32(e + 8) });
    }
    return out;
  };
  const ascii = e => (e && e.type === 2 && e.count >= 19 ? t.toString('latin1', e.value, e.value + 19) : null);
  const ifd0 = entries(u32(4));
  const exifPtr = ifd0.get(0x8769);
  const original = exifPtr ? ascii(entries(exifPtr.value).get(0x9003)) : null;
  const raw = original || ascii(ifd0.get(0x0132));
  const m = raw && /^(\d{4}):(\d{2}):(\d{2})/.exec(raw);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return validDate(y, mo, d) ? fmt(y, mo, d) : null;
}

function readHead(file, bytes = 256 * 1024) {
  const fd = fs.openSync(path.toNamespacedPath(file), 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

export function pickDate(full, name, st, useMtime) {
  if (/\.jpe?g$/i.test(name)) {
    const d = exifDate(readHead(full));
    if (d) return { date: d, source: 'EXIF 拍攝時間' };
  }
  const fromName = dateFromName(name);
  if (fromName) return { date: fromName, source: '檔名日期' };
  if (!useMtime) return null;
  const t = st.mtime;
  return { date: fmt(t.getFullYear(), t.getMonth() + 1, t.getDate()), source: '修改日（可能不是拍攝日）' };
}

export function bucket(date, by) {
  const [y, m] = date.split('-');
  if (by === 'year') return y;
  return path.join(y, by === 'month' ? `${y}-${m}` : date);
}

export function buildPlan(o) {
  const root = path.resolve(o.root);
  checkPath(root);
  const ext = new Set(o.ext);
  const moves = [];
  const skipped = [];
  const sources = {};
  const taken = new Set();
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    const entries = fs.readdirSync(path.toNamespacedPath(dir), { withFileTypes: true });
    if (dir !== root && entries.some(e => isProjectMarker(e.name))) {
      skipped.push({ path: path.relative(root, dir), why: '程式專案，整夾保留' });
      continue;
    }
    const names = new Set(entries.map(e => e.name.toLowerCase()));
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full);
      const lower = e.name.toLowerCase();
      if (e.isSymbolicLink()) {
        skipped.push({ path: rel, why: '連結、junction 或雲端佔位項目，未跟隨；請先下載到本機或直接指定實體路徑' });
        continue;
      }
      if (e.isDirectory()) {
        const page = lower.replace(/(\.files|_files)$/, '');
        const bundle = page !== lower && (names.has(page + '.htm') || names.has(page + '.html'));
        if (o.recursive && !SKIP_DIRS.has(lower) && !bundle) stack.push(full);
        continue;
      }
      if (!e.isFile() || !ext.has(path.extname(lower)) || JUNK.test(e.name)) continue;
      if (SENSITIVE.test(e.name)) {
        skipped.push({ path: rel, why: '檔名疑似敏感，留原位' });
        continue;
      }
      const st = fs.lstatSync(path.toNamespacedPath(full));
      if (!st.size) {
        skipped.push({ path: rel, why: '空檔' });
        continue;
      }
      const picked = pickDate(full, e.name, st, o.mtime);
      if (!picked) {
        skipped.push({ path: rel, why: '找不到日期' });
        continue;
      }
      const to = path.join(o.to, bucket(picked.date, o.by), e.name);
      if (path.normalize(to) === path.normalize(rel)) continue;
      const key = to.toLowerCase();
      if (taken.has(key) || fs.existsSync(path.toNamespacedPath(path.join(root, to)))) {
        skipped.push({ path: rel, why: '目標已有同名檔：' + to });
        continue;
      }
      taken.add(key);
      sources[picked.source] = (sources[picked.source] || 0) + 1;
      moves.push({ from: rel, to, reason: `依日期歸檔：${picked.date}（${picked.source}）` });
    }
  }
  moves.sort((a, b) => a.to.localeCompare(b.to));
  return { sourceRoot: root, moves, skipped, sources };
}

function main(argv) {
  let o;
  try {
    o = parseArgs(argv);
  } catch (err) {
    console.error('參數錯誤：' + err.message + '\n\n' + HELP);
    return 2;
  }
  if (o.help) {
    console.log(HELP);
    return 0;
  }
  const out = path.resolve(o.out);
  checkPath(out);
  const root = path.resolve(o.root);
  const rel = path.relative(fs.realpathSync.native(root), fs.realpathSync.native(path.dirname(out)));
  if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)) throw new Error('請將計畫放在整理範圍外');
  const { sourceRoot, moves, skipped, sources } = buildPlan(o);
  for (const s of skipped) console.log(`略過 ${s.path}：${s.why}`);
  if (!moves.length) throw new Error('沒有需要歸檔的檔案');
  fs.writeFileSync(out, JSON.stringify({ sourceRoot, moves }, null, 2), { flag: 'wx', mode: 0o600 });
  const by = Object.entries(sources).map(([k, n]) => `${k} ${n}`).join('、');
  console.log(`已產生計畫：${moves.length} 筆（日期來源：${by}），略過 ${skipped.length} 筆。尚未搬移，請先預演：`);
  console.log(`node scripts/move-plan.mjs --plan "${out}" --hash`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error('停止：' + err.message);
    process.exitCode = 1;
  }
}
