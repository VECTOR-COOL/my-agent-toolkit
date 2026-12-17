#!/usr/bin/env node
// 唯讀盤點目錄：統計、年份分布、內容輪廓與整理方法建議、風險旗標、成組單位、重複檔（大小 → 頭尾雜湊 → 全檔 SHA-256）。
// 只讀檔案屬性與雜湊，不輸出任何檔案內容。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkPath, isProjectMarker } from './paths.mjs';
import { analyzeProject } from './project-analysis.mjs';
import { adviseMethods } from './method-advisor.mjs';

const HELP = `用法：node scan.mjs <目錄> [選項]

唯讀盤點，不移動、不刪除、不輸出檔案內容。

選項：
  --out <檔案>          另存完整 JSON 盤點結果（限掃描目錄外的新檔）
  --force               允許覆寫 --out 指定的普通檔案（拒絕連結）
  --exclude <名稱,...>  略過的子資料夾名稱（預設：垃圾桶,待確認,_整理紀錄；根目錄本身一律掃描）
  --project             專案資料分類、版本關聯與重複檔複核（包含 --dupes）
  --dupes               找完全相同的重複檔（略過空檔與疑似敏感檔名）
  --max-hash-mb <數字>  全檔雜湊的單檔上限 MB（預設 1024，超過只標「未全檔驗證」）
  --recent-years <數字> 幾年內修改算「近期」（預設 2）
  --list <數字>         每個旗標最多列幾筆（預設 30）
  -h, --help            顯示說明

結束碼：0 成功、1 執行失敗或專案盤點不完整、2 參數錯誤`;

const IS_WIN = process.platform === 'win32';
const JUNK_NAMES = new Set(['thumbs.db', 'ehthumbs.db', '.ds_store']);
const JUNK_DIRS = new Set(['__macosx']);
const SYSTEM_KEEP = new Set(['desktop.ini']);
const DOC_EXT = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.pps', '.odt', '.ods', '.odp', '.pages', '.numbers', '.key']);
const INSTALLER_EXT = new Set(['.exe', '.msi', '.dmg', '.pkg', '.apk', '.iso']);
const ARCHIVE_EXT = new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.bz2', '.xz']);
const PERSONAL_MEDIA_EXT = new Set(['.jpg', '.jpeg', '.heic', '.png', '.mp4', '.mov', '.m4v', '.3gp', '.raw', '.cr2', '.nef', '.arw', '.dng']);
const SENSITIVE_RE = /(password|passwd|密碼|帳密|帳號|私鑰|金鑰|credential|secret|token|api[_-]?key|^\.env|\.env$|id_(?:rsa|dsa|ed25519|ecdsa)|\.(?:pem|ppk|key|pfx|p12|kdbx)$|google-services\.json$|wp-config\.php$)/i;
const CLOUD_RE = /^(onedrive.*|dropbox.*|google drive|googledrive|我的雲端硬碟|共用雲端硬碟|shared drives|icloud ?drive|box)$/i;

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
    else if (a === '--project') opts.project = opts.dupes = true;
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

function checkOutput(root, out, force) {
  const dest = path.resolve(out);
  checkPath(dest);
  const realRoot = fs.realpathSync.native(lp(root));
  const parent = fs.realpathSync.native(lp(path.dirname(dest)));
  const rel = path.relative(realRoot, parent);
  if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)) {
    throw new Error('盤點結果必須存放在掃描目錄以外');
  }
  const st = fs.lstatSync(lp(dest), { throwIfNoEntry: false });
  if (st && (!force || !st.isFile() || st.nlink !== 1)) throw new Error('輸出檔已存在或不是獨立普通檔案');
  return st;
}

// 新檔獨佔建立。覆寫時先確認開啟的是原本獨立的檔案，再截短。
function writeReport(result, out, original) {
  const data = JSON.stringify(result, null, 2);
  const st = checkOutput(result.root, out, !!original);
  if (original && (!st || st.dev !== original.dev || st.ino !== original.ino)) throw new Error('輸出檔已被替換');
  const fd = fs.openSync(lp(out), st ? 'r+' : 'wx', 0o600);
  try {
    if (st) {
      const now = fs.fstatSync(fd);
      if (now.dev !== st.dev || now.ino !== st.ino || now.nlink !== 1) throw new Error('輸出檔已被替換');
      fs.ftruncateSync(fd);
    }
    fs.writeFileSync(fd, data);
  } finally {
    fs.closeSync(fd);
  }
}

const buffer = Buffer.allocUnsafe(128 * 1024);
function hashFile(file, partial) {
  const { full, size, dev, ino, ctimeMs } = file;
  checkPath(full);
  const fd = fs.openSync(lp(full), 'r');
  const check = () => {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.dev !== dev || st.ino !== ino || st.size !== size || st.ctimeMs !== ctimeMs) {
      throw new Error('盤點期間檔案異動');
    }
  };
  try {
    check();
    const h = crypto.createHash('sha256');
    const read = (offset, end) => {
      while (offset < end) {
        const n = fs.readSync(fd, buffer, 0, Math.min(end - offset, buffer.length), offset);
        if (n === 0) throw new Error('檔案讀取不完整');
        h.update(buffer.subarray(0, n));
        offset += n;
      }
    };
    if (partial && size > buffer.length) {
      read(0, 65536);
      read(size - 65536, size);
    } else {
      read(0, size);
    }
    check();
    return h.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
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
  checkPath(root);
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
  const outputStat = opts.out && checkOutput(root, opts.out, opts.force);

  const excludeSet = new Set(opts.exclude.map(s => s.toLowerCase()));
  const recentCut = Date.now() - opts.recentYears * 365.25 * 24 * 3600 * 1000;
  const result = {
    root,
    scannedAt: new Date().toISOString(),
    totals: { files: 0, dirs: 0, bytes: 0 },
    extCounts: {},
    years: {},
    topItems: Object.create(null),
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

  const shape = { rootFiles: 0, maxDepth: 0, deepFiles: 0, longPaths: 0, kinds: { code: 0, media: 0, document: 0, installer: 0, archive: 0, other: 0 } };
  const files = [];
  const stack = [{ dir: root, code: false, sensitive: SENSITIVE_RE.test(path.basename(root)) }];
  while (stack.length) {
    const { dir, code, sensitive } = stack.pop();
    let entries;
    try {
      checkPath(dir);
      entries = fs.readdirSync(lp(dir), { withFileTypes: true });
    } catch (err) {
      result.errors.push({ path: path.relative(root, dir) || '.', error: err.code || err.message });
      continue;
    }
    const relDir = path.relative(root, dir);
    const names = new Set(entries.map(e => e.name.toLowerCase()));
    const insideProject = code || entries.some(e => isProjectMarker(e.name));
    if (insideProject && !code) result.units.projectRoots.push(relDir || '.');
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full);
      const lower = e.name.toLowerCase();
      const isSensitive = sensitive || SENSITIVE_RE.test(e.name);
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
        if (base !== e.name && (names.has(`${base}.htm`.toLowerCase()) || names.has(`${base}.html`.toLowerCase()))) {
          result.units.htmlBundles.push(path.join(relDir, base));
        }
        if ([...ARCHIVE_EXT].some(x => names.has(`${lower}${x}`))) result.units.archivePairs.push(rel);
        if (!result.topItems[top]) result.topItems[top] = { type: 'dir', files: 0, bytes: 0, minYear: 9999, maxYear: 0 };
        stack.push({ dir: full, code: insideProject, sensitive: isSensitive });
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

      const depth = rel.split(path.sep).length;
      if (depth === 1) shape.rootFiles++;
      shape.maxDepth = Math.max(shape.maxDepth, depth);
      if (depth > 4) shape.deepFiles++;
      if (full.length > 200) shape.longPaths++;
      const kind = insideProject ? 'code' : PERSONAL_MEDIA_EXT.has(ext) ? 'media' : DOC_EXT.has(ext) ? 'document'
        : INSTALLER_EXT.has(ext) ? 'installer' : ARCHIVE_EXT.has(ext) ? 'archive' : 'other';
      shape.kinds[kind]++;

      const item = { path: rel, bytes: st.size, mtime: st.mtime.toISOString().slice(0, 10) };
      const junk = JUNK_NAMES.has(lower) || /^~\$/.test(e.name) || /^~wrl.*\.tmp$/i.test(e.name) || ext === '.tmp';
      const document = DOC_EXT.has(ext) && !junk;
      if (SYSTEM_KEEP.has(lower)) result.flags.systemKeep.push(item);
      else if (junk) result.flags.junk.push(rel);
      else if (st.size === 0) result.flags.emptyFiles.push(rel);
      if (isSensitive) result.flags.sensitiveName.push(item);
      if (document) result.flags.documents.push(item);
      if (st.mtimeMs >= recentCut) result.flags.recent.push(item);
      if (INSTALLER_EXT.has(ext)) result.flags.installers.push(item);
      if (ARCHIVE_EXT.has(ext)) result.flags.archives.push(item);
      if (PERSONAL_MEDIA_EXT.has(ext)) result.flags.personalMedia++;
      if (opts.dupes) files.push({
        full, rel, size: st.size, dev: st.dev, ino: st.ino, ctimeMs: st.ctimeMs,
        document, code: insideProject, sensitive: isSensitive, media: PERSONAL_MEDIA_EXT.has(ext),
        archive: ARCHIVE_EXT.has(ext), hardlink: st.nlink > 1, special: !st.size || junk || SYSTEM_KEEP.has(lower),
      });
    }
  }

  const topNames = Object.entries(result.topItems).filter(([, t]) => t.type === 'dir').map(([n]) => n);
  result.profile = {
    ...shape, files: result.totals.files, topDirs: topNames.length, topNames, rootName: path.basename(root),
    projectRootIsSelf: result.units.projectRoots.includes('.'),
  };
  result.advice = adviseMethods(result.profile);

  if (opts.dupes) {
    const bySize = new Map();
    for (const f of files) {
      if (!f.size || f.sensitive) continue;
      if (!bySize.has(f.size)) bySize.set(f.size, []);
      bySize.get(f.size).push(f);
    }
    const maxHash = opts.maxHashMb * 1024 * 1024;
    for (const [size, group] of bySize) {
      if (group.length < 2) continue;
      const byPartial = new Map();
      for (const f of group) {
        try {
          const k = hashFile(f, true);
          if (!byPartial.has(k)) byPartial.set(k, []);
          byPartial.get(k).push(f);
        } catch (err) {
          result.errors.push({ path: f.rel, error: `雜湊失敗 ${err.code || err.message}` });
        }
      }
      for (const [partial, pg] of byPartial) {
        if (pg.length < 2) continue;
        if (size > maxHash) {
          result.duplicates.push({ bytes: size, verified: false, note: '超過全檔雜湊上限，只比對大小與頭尾', paths: pg.map(f => f.rel) });
          continue;
        }
        const byFull = new Map();
        for (const f of pg) {
          try {
            const k = size <= buffer.length ? partial : hashFile(f, false);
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

  if (opts.project) result.project = analyzeProject(result, files);

  // ---- 文字摘要 ----
  const L = opts.list;
  const out = [];
  out.push(`盤點：${root}`);
  out.push(`總計：${result.totals.files} 檔、${result.totals.dirs} 資料夾、${fmtBytes(result.totals.bytes)}`);
  for (const w of result.warnings) out.push(`⚠ ${w}`);
  const topExt = Object.entries(result.extCounts).sort((a, b) => b[1] - a[1]).slice(0, 12);
  out.push(`主要副檔名：${topExt.map(([k, v]) => `${k} ${v}`).join('、')}`);
  out.push(`修改年份分布：${Object.entries(result.years).sort().map(([y, n]) => `${y}:${n}`).join(' ')}`);
  const k = result.profile.kinds;
  out.push(`內容輪廓：根目錄散檔 ${result.profile.rootFiles}、頂層資料夾 ${result.profile.topDirs}、最深 ${result.profile.maxDepth} 層｜程式 ${k.code}、照片影片 ${k.media}、文件 ${k.document}、安裝檔 ${k.installer}、壓縮檔 ${k.archive}、其他 ${k.other}`);
  out.push('建議整理方法（依序參考，由使用者決定）：');
  for (const s of result.advice.suggestions) out.push(`  - ${s.method}｜${s.label}｜依據：${s.why}`);
  for (const n of result.advice.notes) out.push(`  ⚠ ${n}`);
  out.push('\n頂層項目（依大小）：');
  const topItems = Object.entries(result.topItems).sort((a, b) => b[1].bytes - a[1].bytes);
  for (const [name, t] of topItems.slice(0, L)) {
    const yr = t.files ? `${t.minYear}~${t.maxYear}` : '空';
    out.push(`  ${t.type === 'dir' ? '[夾]' : '[檔]'} ${name} | ${t.files} 檔 | ${fmtBytes(t.bytes)} | ${yr}`);
  }
  if (topItems.length > L) out.push(`  …另 ${topItems.length - L} 筆`);
  const sample = paths => paths.slice(0, L).join(' | ') + (paths.length > L ? ` …另 ${paths.length - L} 筆` : '');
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
  if (opts.project) {
    const { categories, series, summary } = result.project;
    out.push('\n專案分類建議：' + Object.entries(categories).map(([k, n]) => `${k} ${n} 檔`).join('、'));
    section('疑似同系列（各版本、格式皆保留）', series, s => sample(s.paths));
    out.push(`全檔相同 ${summary.verifiedGroups} 組，含保護 ${summary.protectedGroups} 組、待選主本 ${summary.candidateGroups} 組（副本 ${fmtBytes(summary.duplicateBytes)}，隔離不釋放空間）。未驗證 ${summary.unverifiedGroups} 組。`);
  }
  if (opts.dupes) {
    section('相同或疑似重複檔（空檔、疑似敏感檔未雜湊）', result.duplicates, d => {
      const status = !d.verified ? '未全檔驗證' : d.review === 'protected' ? '全檔相同，保護：' + d.reasons.join('、') : '全檔相同，待確認主本';
      return `${fmtBytes(d.bytes)} × ${d.paths.length}（${status}）：${sample(d.paths)}`;
    });
  }
  section('連結／junction（未跟隨，不搬）', result.links);
  section('已略過的資料夾', result.excluded);
  section('無法讀取（不可當作 0）', result.errors, e => `${e.path}：${e.error}`);
  console.log(out.join('\n'));

  if (opts.out) {
    writeReport(result, opts.out, outputStat);
    console.log(`\n完整結果：${path.resolve(opts.out)}`);
  }
  if (opts.project && result.errors.length) {
    console.error('盤點不完整，請排除讀取錯誤後重掃，暫停去重。');
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error(`執行失敗：${err.stack || err.message}`);
  process.exit(1);
});
