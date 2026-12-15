#!/usr/bin/env node
// 唯讀盤點目錄：統計、年份分布、風險旗標、成組單位、重複檔（大小 → 頭尾雜湊 → 全檔 SHA-256）。
// 只讀檔案屬性與雜湊，不輸出任何檔案內容。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const HELP = `用法：node scan.mjs <目錄> [選項]

唯讀盤點，不移動、不刪除、不輸出檔案內容。

選項：
  --out <檔案>          另存完整 JSON 盤點結果（檔案已存在則失敗，除非加 --force）
  --force               允許覆寫 --out 指定的檔案
  --exclude <名稱,...>  略過的子資料夾名稱（預設：垃圾桶,待確認,_整理紀錄；根目錄本身一律掃描）
  --dupes               找完全相同的重複檔（大小 → 頭尾 64KB 雜湊 → 全檔 SHA-256）
  --max-hash-mb <數字>  全檔雜湊的單檔上限 MB（預設 1024，超過只標「未全檔驗證」）
  --recent-years <數字> 幾年內修改算「近期」（預設 2）
  --list <數字>         每個旗標最多列幾筆（預設 30）
  -h, --help            顯示說明

結束碼：0 成功、1 執行失敗、2 參數錯誤`;

const IS_WIN = process.platform === 'win32';
const JUNK_NAMES = new Set(['thumbs.db', 'ehthumbs.db', '.ds_store']);
const JUNK_DIRS = new Set(['__macosx']);
const SYSTEM_KEEP = new Set(['desktop.ini']);
const DOC_EXT = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.pps', '.odt', '.ods', '.odp', '.pages', '.numbers', '.key']);
const INSTALLER_EXT = new Set(['.exe', '.msi', '.dmg', '.pkg', '.apk', '.iso']);
const ARCHIVE_EXT = new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.bz2', '.xz']);
const PERSONAL_MEDIA_EXT = new Set(['.jpg', '.jpeg', '.heic', '.png', '.mp4', '.mov', '.m4v', '.3gp', '.raw', '.cr2', '.nef', '.arw', '.dng']);
const SENSITIVE_RE = /(password|passwd|密碼|帳密|帳號|credential|secret|token|api[_-]?key|^\.env|\.env$|id_rsa|\.pem$|\.pfx$|\.p12$|google-services\.json$|wp-config\.php$|\.kdbx$)/i;
const PROJECT_MARKERS = new Set(['.git', 'package.json', 'composer.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'cargo.toml', 'wp-config.php']);
const PROJECT_MARKER_EXT = ['.sln', '.csproj'];
const CLOUD_RE = /^(onedrive.*|dropbox.*|google drive|googledrive|我的雲端硬碟|icloud ?drive|box)$/i;

function lp(p) {
  const abs = path.resolve(p);
  if (!IS_WIN || abs.startsWith('\\\\?\\')) return abs;
  if (abs.startsWith('\\\\')) return '\\\\?\\UNC\\' + abs.slice(2);
  return '\\\\?\\' + abs;
}

function parseArgs(argv) {
  const opts = { exclude: ['垃圾桶', '待確認', '_整理紀錄'], dupes: false, maxHashMb: 1024, recentYears: 2, list: 30, force: false };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} 需要參數值`);
      return argv[++i];
    };
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--out') opts.out = next();
    else if (a === '--force') opts.force = true;
    else if (a === '--exclude') opts.exclude = next().split(',').map(s => s.trim()).filter(Boolean);
    else if (a === '--dupes') opts.dupes = true;
    else if (a === '--max-hash-mb') opts.maxHashMb = Number(next());
    else if (a === '--recent-years') opts.recentYears = Number(next());
    else if (a === '--list') opts.list = Number(next());
    else if (a.startsWith('-')) throw new Error(`未知選項：${a}`);
    else pos.push(a);
  }
  if (!opts.help && pos.length !== 1) throw new Error('請指定一個要盤點的目錄');
  for (const k of ['maxHashMb', 'recentYears', 'list']) {
    if (!Number.isFinite(opts[k]) || opts[k] <= 0) throw new Error(`--${k} 必須是正數`);
  }
  opts.root = pos[0];
  return opts;
}

function fmtBytes(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(2)} MB`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function hashPartial(file, size) {
  const chunk = 64 * 1024;
  const fd = fs.openSync(lp(file), 'r');
  try {
    const h = crypto.createHash('sha256');
    const head = Buffer.alloc(Math.min(chunk, size));
    fs.readSync(fd, head, 0, head.length, 0);
    h.update(head);
    if (size > chunk) {
      const tailLen = Math.min(chunk, size - chunk);
      const tail = Buffer.alloc(tailLen);
      fs.readSync(fd, tail, 0, tailLen, size - tailLen);
      h.update(tail);
    }
    return h.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

function hashFull(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(lp(file))
      .on('data', d => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}

function cloudWarning(root) {
  const abs = path.resolve(root);
  const envRoots = [process.env.OneDrive, process.env.OneDriveCommercial, process.env.OneDriveConsumer].filter(Boolean);
  for (const r of envRoots) {
    const rel = path.relative(path.resolve(r).toLowerCase(), abs.toLowerCase());
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) return `位於 OneDrive 同步資料夾（${r}）`;
  }
  const seg = abs.split(/[\\/]+/).find(s => CLOUD_RE.test(s));
  return seg ? `路徑含雲端同步資料夾名稱「${seg}」` : null;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`參數錯誤：${err.message}\n\n${HELP}`);
    process.exit(2);
  }
  if (opts.help) {
    console.log(HELP);
    return;
  }

  const root = path.resolve(opts.root);
  let rootStat;
  try {
    rootStat = fs.lstatSync(lp(root));
  } catch {
    console.error(`找不到目錄：${root}`);
    process.exit(1);
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    console.error(`不是一般資料夾（可能是檔案或連結）：${root}`);
    process.exit(1);
  }
  if (opts.out && fs.existsSync(opts.out) && !opts.force) {
    console.error(`輸出檔已存在：${opts.out}（加 --force 才覆寫）`);
    process.exit(1);
  }

  const excludeSet = new Set(opts.exclude.map(s => s.toLowerCase()));
  const recentCut = Date.now() - opts.recentYears * 365.25 * 24 * 3600 * 1000;
  const result = {
    root,
    scannedAt: new Date().toISOString(),
    totals: { files: 0, dirs: 0, bytes: 0 },
    extCounts: {},
    years: {},
    topItems: {},
    flags: { junk: [], emptyFiles: [], systemKeep: [], sensitiveName: [], documents: [], recent: [], installers: [], archives: [], personalMedia: 0 },
    units: { projectRoots: [], htmlBundles: [], archivePairs: [] },
    links: [],
    excluded: [],
    errors: [],
    warnings: [],
    duplicates: [],
  };
  const cw = cloudWarning(root);
  if (cw) result.warnings.push(`${cw}：先暫停同步，並確認檔案已下載到本機（非僅雲端佔位檔），再搬移`);

  const files = [];
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(lp(dir), { withFileTypes: true });
    } catch (err) {
      result.errors.push({ path: path.relative(root, dir) || '.', error: err.code || err.message });
      continue;
    }
    const relDir = path.relative(root, dir);
    const names = new Set(entries.map(e => e.name.toLowerCase()));
    const insideProject = result.units.projectRoots.some(r => relDir.startsWith(r + path.sep));
    if (relDir && !insideProject && [...names].some(n => PROJECT_MARKERS.has(n) || PROJECT_MARKER_EXT.some(x => n.endsWith(x)))) {
      result.units.projectRoots.push(relDir);
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full);
      const lower = e.name.toLowerCase();
      let st;
      try {
        st = fs.lstatSync(lp(full));
      } catch (err) {
        result.errors.push({ path: rel, error: err.code || err.message });
        continue;
      }
      const top = rel.split(path.sep)[0];
      if (st.isSymbolicLink()) {
        result.links.push(rel);
        continue;
      }
      if (st.isDirectory()) {
        if (excludeSet.has(lower)) {
          result.excluded.push(rel);
          continue;
        }
        result.totals.dirs++;
        if (JUNK_DIRS.has(lower)) result.flags.junk.push(rel + path.sep);
        const base = e.name.replace(/(\.files|_files)$/i, '');
        if (base !== e.name && [...names].some(n => n === `${base}.htm`.toLowerCase() || n === `${base}.html`.toLowerCase())) {
          result.units.htmlBundles.push(path.join(relDir, base));
        }
        if ([...ARCHIVE_EXT].some(x => names.has(`${lower}${x}`))) result.units.archivePairs.push(rel);
        if (!result.topItems[top]) result.topItems[top] = { type: 'dir', files: 0, bytes: 0, minYear: 9999, maxYear: 0 };
        stack.push(full);
        continue;
      }
      if (!st.isFile()) continue;
      const ext = path.extname(lower);
      const year = st.mtime.getFullYear();
      result.totals.files++;
      result.totals.bytes += st.size;
      result.extCounts[ext || '(無副檔名)'] = (result.extCounts[ext || '(無副檔名)'] || 0) + 1;
      result.years[year] = (result.years[year] || 0) + 1;
      if (!result.topItems[top]) result.topItems[top] = { type: rel === top ? 'file' : 'dir', files: 0, bytes: 0, minYear: 9999, maxYear: 0 };
      const t = result.topItems[top];
      t.files++;
      t.bytes += st.size;
      t.minYear = Math.min(t.minYear, year);
      t.maxYear = Math.max(t.maxYear, year);

      const item = { path: rel, bytes: st.size, mtime: st.mtime.toISOString().slice(0, 10) };
      if (SYSTEM_KEEP.has(lower)) result.flags.systemKeep.push(item);
      else if (JUNK_NAMES.has(lower) || /^~\$/.test(e.name) || /^~wrl.*\.tmp$/i.test(e.name) || ext === '.tmp') result.flags.junk.push(rel);
      else if (st.size === 0) result.flags.emptyFiles.push(rel);
      if (SENSITIVE_RE.test(e.name)) result.flags.sensitiveName.push(item);
      if (DOC_EXT.has(ext) && !/^~\$/.test(e.name)) result.flags.documents.push(item);
      if (st.mtimeMs >= recentCut) result.flags.recent.push(item);
      if (INSTALLER_EXT.has(ext)) result.flags.installers.push(item);
      if (ARCHIVE_EXT.has(ext)) result.flags.archives.push(item);
      if (PERSONAL_MEDIA_EXT.has(ext)) result.flags.personalMedia++;
      if (st.size > 0) files.push({ full, rel, size: st.size });
    }
  }

  if (opts.dupes) {
    const bySize = new Map();
    for (const f of files) {
      if (!bySize.has(f.size)) bySize.set(f.size, []);
      bySize.get(f.size).push(f);
    }
    const maxHash = opts.maxHashMb * 1024 * 1024;
    for (const [size, group] of bySize) {
      if (group.length < 2) continue;
      const byPartial = new Map();
      for (const f of group) {
        try {
          const k = hashPartial(f.full, size);
          if (!byPartial.has(k)) byPartial.set(k, []);
          byPartial.get(k).push(f);
        } catch (err) {
          result.errors.push({ path: f.rel, error: `雜湊失敗 ${err.code || err.message}` });
        }
      }
      for (const pg of byPartial.values()) {
        if (pg.length < 2) continue;
        if (size > maxHash) {
          result.duplicates.push({ bytes: size, verified: false, note: '超過全檔雜湊上限，只比對大小與頭尾', paths: pg.map(f => f.rel) });
          continue;
        }
        const byFull = new Map();
        for (const f of pg) {
          try {
            const k = await hashFull(f.full);
            if (!byFull.has(k)) byFull.set(k, []);
            byFull.get(k).push(f);
          } catch (err) {
            result.errors.push({ path: f.rel, error: `雜湊失敗 ${err.code || err.message}` });
          }
        }
        for (const [sha, fg] of byFull) {
          if (fg.length > 1) result.duplicates.push({ bytes: size, verified: true, sha256: sha, paths: fg.map(f => f.rel) });
        }
      }
    }
    result.duplicates.sort((a, b) => b.bytes * b.paths.length - a.bytes * a.paths.length);
  }

  // ---- 文字摘要 ----
  const L = opts.list;
  const out = [];
  out.push(`盤點：${root}`);
  out.push(`總計：${result.totals.files} 檔、${result.totals.dirs} 資料夾、${fmtBytes(result.totals.bytes)}`);
  for (const w of result.warnings) out.push(`⚠ ${w}`);
  const topExt = Object.entries(result.extCounts).sort((a, b) => b[1] - a[1]).slice(0, 12);
  out.push(`主要副檔名：${topExt.map(([k, v]) => `${k} ${v}`).join('、')}`);
  out.push(`修改年份分布：${Object.entries(result.years).sort().map(([y, n]) => `${y}:${n}`).join(' ')}`);
  out.push('\n頂層項目（依大小）：');
  for (const [name, t] of Object.entries(result.topItems).sort((a, b) => b[1].bytes - a[1].bytes)) {
    const yr = t.files ? `${t.minYear}~${t.maxYear}` : '空';
    out.push(`  ${t.type === 'dir' ? '[夾]' : '[檔]'} ${name} | ${t.files} 檔 | ${fmtBytes(t.bytes)} | ${yr}`);
  }
  const section = (title, arr, fmt = x => (typeof x === 'string' ? x : `${x.path}（${fmtBytes(x.bytes)}，${x.mtime}）`)) => {
    if (!arr.length) return;
    out.push(`\n${title}：${arr.length} 筆`);
    for (const x of arr.slice(0, L)) out.push(`  - ${fmt(x)}`);
    if (arr.length > L) out.push(`  …另 ${arr.length - L} 筆（見 --out JSON）`);
  };
  section('成組單位：專案根目錄（整夾一起搬，不拆）', result.units.projectRoots);
  section('成組單位：網頁存檔（.htm 與 .files 一起搬）', result.units.htmlBundles);
  section('成組單位：壓縮檔與同名解壓夾（疑似重複，需確認）', result.units.archivePairs);
  section('檔名疑似含帳密／金鑰（不讀內容，提醒使用者）', result.flags.sensitiveName);
  section('文件類（報價、合約、報告常藏在這，清空前必看）', result.flags.documents);
  section(`近 ${opts.recentYears} 年修改`, result.flags.recent);
  section('安裝檔', result.flags.installers);
  section('壓縮檔', result.flags.archives);
  section('系統暫存與雜檔（Trivial）', result.flags.junk);
  section('0 位元組空檔', result.flags.emptyFiles);
  section('系統檔（desktop.ini，隨資料夾移動，不單獨處理）', result.flags.systemKeep);
  if (result.flags.personalMedia) out.push(`\n照片／影片類：${result.flags.personalMedia} 檔（可能是不可取代的個人資料，預設保留）`);
  if (opts.dupes) {
    section('重複檔群組（SHA-256 全檔相同；需指定保留哪一份）', result.duplicates, d => `${fmtBytes(d.bytes)} × ${d.paths.length}${d.verified ? '' : '（未全檔驗證）'}：${d.paths.join(' | ')}`);
  }
  section('連結／junction（未跟隨，不搬）', result.links);
  section('已略過的資料夾', result.excluded);
  section('無法讀取（不可當作 0）', result.errors, e => `${e.path}：${e.error}`);
  console.log(out.join('\n'));

  if (opts.out) {
    fs.writeFileSync(opts.out, JSON.stringify(result, null, 2));
    console.log(`\n完整結果：${path.resolve(opts.out)}`);
  }
}

main().catch(err => {
  console.error(`執行失敗：${err.stack || err.message}`);
  process.exit(1);
});
