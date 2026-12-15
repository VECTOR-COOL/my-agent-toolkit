#!/usr/bin/env node
// 依搬移計畫安全移動：預設只預演；--apply 才動手，逐項驗證並寫移動紀錄（manifest），可用 --undo 還原。
// 只做「移動」：同磁碟目錄用 rename、普通檔先建立硬連結；跨磁碟先複製、逐檔核對，全數相符才移除來源。從不覆寫、從不清空垃圾桶。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkPath, isProjectMarker, statIfPresent } from './paths.mjs';

const HELP = `用法：
  node move-plan.mjs --plan <plan.json>                 預演（不變更任何檔案）
  node move-plan.mjs --plan <plan.json> --apply         執行並寫移動紀錄
  node move-plan.mjs --undo <manifest.json> [--apply]   依移動紀錄反向還原（預設預演）

選項：
  --manifest <檔案>  移動紀錄路徑（預設：<targetRoot>/垃圾桶/_整理紀錄/<時間>_manifest.json）
  --hash             同磁碟移動也逐檔比對 SHA-256（複製時一律核對）
  --force-copy       同磁碟也改用「複製→核對→移除」
  -h, --help         顯示說明

plan.json 格式：
  {
    "sourceRoot": "D:\\\\舊資料",
    "targetRoot": "C:\\\\Users\\\\me\\\\Desktop\\\\整理",
    "moves": [
      { "from": "技術/舊框架", "to": "垃圾桶/2026-12-15_技術_過時/舊框架", "reason": "已停止維護" }
    ]
  }
  根目錄須為絕對路徑，省略 targetRoot 即為原地整理。
  from 相對於 sourceRoot、to 相對於 targetRoot（也可寫絕對路徑，但必須在根目錄內）。

  去重時每筆必填 duplicateOf（相對 sourceRoot 的保留檔）和 sha256（盤點的完整 SHA-256），
  to 必須在 targetRoot/垃圾桶/ 下。保留檔不可同批移動。

結束碼：0 成功、1 驗證或執行失敗、2 參數錯誤`;

const IS_WIN = process.platform === 'win32';
const LOG_DIR = '_整理紀錄';

function lp(p) {
  const abs = path.resolve(p);
  if (!IS_WIN || abs.startsWith('\\\\?\\')) return abs;
  if (abs.startsWith('\\\\')) return '\\\\?\\UNC\\' + abs.slice(2);
  return '\\\\?\\' + abs;
}
const norm = p => (IS_WIN ? path.resolve(p).toLowerCase() : path.resolve(p));
const samePath = (a, b) => norm(a) === norm(b);
function isInside(child, parent) {
  const rel = path.relative(norm(parent), norm(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}
const exists = p => Boolean(statIfPresent(p));
const fmtBytes = n => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`);
const stamp = () => {
  const d = new Date();
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}_${crypto.randomUUID().slice(0, 8)}`;
};

function parseArgs(argv) {
  const o = { apply: false, hash: false, forceCopy: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} 需要參數值`);
      return argv[++i];
    };
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '--plan') o.plan = next();
    else if (a === '--undo') o.undo = next();
    else if (a === '--manifest') o.manifest = next();
    else if (a === '--apply') o.apply = true;
    else if (a === '--hash') o.hash = true;
    else if (a === '--force-copy') o.forceCopy = true;
    else throw new Error(`未知參數：${a}`);
  }
  if (!o.help && !o.plan === !o.undo) throw new Error('請擇一指定 --plan 或 --undo');
  return o;
}

// 目錄也要列入，避免空目錄遺失，或忽略中途新增的內容。
function inventory(root, hash, copy = false) {
  const files = [];
  const dirs = [];
  const stack = [root];
  while (stack.length) {
    const full = stack.pop();
    const rel = path.relative(root, full) || '.';
    const st = fs.lstatSync(lp(full));
    if (st.isDirectory()) {
      dirs.push(rel);
      for (const name of fs.readdirSync(lp(full))) stack.push(path.join(full, name));
    } else if (st.isFile()) {
      if (copy && st.nlink !== 1) throw new Error('複製時無法保留硬連結：' + full);
      files.push({ rel, size: st.size, digest: hash ? sha256(full) : undefined });
    } else {
      throw new Error('含連結／junction 或特殊檔案，停止：' + full);
    }
  }
  return { files, dirs, bytes: files.reduce((n, f) => n + f.size, 0) };
}

function countTree(root, manifestPath) {
  if (!exists(root)) return 0;
  let n = 0;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const e of fs.readdirSync(lp(dir), { withFileTypes: true })) {
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        stack.push(path.join(dir, e.name));
      } else if (e.isFile() && !samePath(path.join(dir, e.name), manifestPath)) n++;
    }
  }
  return n;
}

function nearestExisting(p) {
  let cur = path.resolve(p);
  while (!exists(cur)) {
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
  return cur;
}

function resolveIn(root, p) {
  return path.isAbsolute(p) ? path.resolve(p) : path.resolve(root, p);
}

function checkUnit(file, root, cache) {
  // 只檢查所選範圍，從資料夾外搬整個程式專案仍然可以。
  let child = file;
  while (!samePath(child, root)) {
    const dir = path.dirname(child);
    if (dir === child) throw new Error('路徑超出檢查範圍');
    if (!exists(dir)) {
      child = dir;
      continue;
    }
    if (!cache.has(dir)) {
      const names = fs.readdirSync(lp(dir));
      cache.set(dir, { project: names.some(isProjectMarker), names: new Set(names.map(n => n.toLowerCase())) });
    }
    const { project, names } = cache.get(dir);
    if (project) throw new Error('不可拆開程式專案：' + dir);
    const name = path.basename(child).toLowerCase();
    const base = name.replace(/(?:\.html?|\.files|_files)$/, '');
    if (base !== name && (names.has(base + '.html') || names.has(base + '.htm')) &&
        (names.has(base + '.files') || names.has(base + '_files'))) {
      throw new Error('網頁存檔需連同所在資料夾整組保留：' + child);
    }
    child = dir;
  }
}

function identity(file) {
  const st = fs.lstatSync(lp(file), { bigint: true });
  if (!st.isFile()) throw new Error('非普通檔案：' + file);
  return { id: st.dev + ':' + st.ino, state: [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join(':') };
}

function verifyDuplicate(m, digests = new Map()) {
  if (!m.duplicateOf) return;
  const ids = new Set();
  for (const file of [m.duplicateOf, m.from]) {
    checkPath(file);
    const st = fs.lstatSync(lp(file));
    if (!st.isFile() || !st.size || st.nlink !== 1) throw new Error('去重只接受非空、無硬連結的普通檔案：' + file);
    const { id } = identity(file);
    if (ids.has(id)) throw new Error('副本與主本指向相同檔案');
    ids.add(id);
    if (!digests.has(file)) digests.set(file, sha256(file));
    if (digests.get(file) !== m.sha256) throw new Error('去重 SHA-256 與盤點不符：' + file);
  }
}

function validate(sourceRoot, targetRoot, rawMoves, { forceCopy, undo }, manifestPath, input) {
  checkPath(sourceRoot);
  checkPath(targetRoot);
  checkPath(manifestPath);
  if (!statIfPresent(sourceRoot)?.isDirectory()) throw new Error('來源目錄不存在或不是資料夾');
  if (exists(targetRoot) && !statIfPresent(targetRoot).isDirectory()) throw new Error('目標不是資料夾');
  if (exists(manifestPath)) throw new Error('移動紀錄已存在（不覆寫）：' + manifestPath);
  if (!Array.isArray(rawMoves) || !rawMoves.length) throw new Error('moves 為空');

  const moves = [];
  const warnings = [];
  const endpoints = new Map();
  const cache = new Map();
  const digests = new Map();
  const space = new Map();
  const canonical = file => {
    const anc = nearestExisting(file);
    return norm(path.resolve(fs.realpathSync.native(lp(anc)), path.relative(anc, file)));
  };
  function reserve(file, label) {
    const key = canonical(file);
    if (endpoints.has(key)) throw new Error(label + ' 與 ' + endpoints.get(key) + ' 路徑相同');
    endpoints.set(key, label);
  }
  reserve(manifestPath, '移動紀錄');
  reserve(input, '計畫或還原檔');
  for (const [i, raw] of rawMoves.entries()) {
    if (typeof raw?.from !== 'string' || typeof raw.to !== 'string') throw new Error('缺少 from 或 to');
    const from = resolveIn(sourceRoot, raw.from);
    const to = resolveIn(targetRoot, raw.to);
    if (!isInside(from, sourceRoot) || !isInside(to, targetRoot)) throw new Error('路徑超出根目錄');
    if (samePath(from, targetRoot) || isInside(targetRoot, from)) throw new Error('不能移動目標根目錄或其上層');
    checkPath(from);
    checkPath(to);
    if (!exists(from)) throw new Error('來源不存在：' + from);
    if (exists(to)) throw new Error('目的地已存在（不覆寫）：' + to);
    if ([from, to].some(p => norm(p).split(path.sep).includes(LOG_DIR))) throw new Error('不可移動整理紀錄或移入紀錄夾');
    checkUnit(from, sourceRoot, cache);
    checkUnit(to, targetRoot, cache);
    reserve(from, '#' + (i + 1) + ' 來源');
    reserve(to, '#' + (i + 1) + ' 目的地');
    const anc = nearestExisting(path.dirname(to));
    const device = fs.statSync(lp(anc)).dev;
    const method = !forceCopy && fs.lstatSync(lp(from)).dev === device ? 'rename' : 'copy';
    const m = { from, to, reason: raw.reason || '', method };
    if (!undo && ('duplicateOf' in raw || 'sha256' in raw || /重複|重覆|去重|duplicat/i.test(m.reason + ' ' + raw.to))) {
      if (typeof raw.duplicateOf !== 'string' || !/^[a-f0-9]{64}$/i.test(raw.sha256 || '')) {
        throw new Error('去重須提供 duplicateOf 和完整 sha256');
      }
      m.duplicateOf = resolveIn(sourceRoot, raw.duplicateOf);
      m.sha256 = raw.sha256.toLowerCase();
      if (!isInside(m.duplicateOf, sourceRoot) || isInside(m.duplicateOf, path.join(sourceRoot, '垃圾桶')) ||
          !isInside(to, path.join(targetRoot, '垃圾桶'))) throw new Error('去重須保留來源內的主本，副本只能移入垃圾桶');
      verifyDuplicate(m, digests);
    }
    if (to.length > 250) warnings.push('路徑超過 250 字元，建議縮短：' + to);
    if (undo) {
      m.expected = raw.expected;
      m.expectedFile = raw.expectedFile;
    }
    const inv = inventory(from, Boolean(m.expected || m.expectedFile), method === 'copy');
    if (inv.dirs.some(dir => path.basename(dir) === LOG_DIR)) throw new Error('來源含移動紀錄，請縮小範圍');
    checkSnapshot(m, inv);
    m.files = inv.files.length;
    m.bytes = inv.bytes;
    if (method === 'copy') {
      const group = space.get(device) || { anc, bytes: 0 };
      group.bytes += inv.bytes;
      space.set(device, group);
    }
    moves.push(m);
  }
  // 逐層查父目錄，避免大量檔案時做每兩筆互比。
  function checkOverlap(file, label) {
    let cur = norm(file);
    while (true) {
      if (endpoints.has(cur)) throw new Error(label + ' 與 ' + endpoints.get(cur) + ' 路徑重疊');
      if (path.dirname(cur) === cur) break;
      cur = path.dirname(cur);
    }
  }
  for (const [file, label] of endpoints) checkOverlap(path.dirname(file), label);
  for (const m of moves) if (m.duplicateOf) checkOverlap(canonical(m.duplicateOf), '保留檔');
  for (const { anc, bytes } of space.values()) {
    const sf = fs.statfsSync(lp(anc));
    if (sf.bavail * sf.bsize < bytes + 1024 ** 3) throw new Error('目的磁碟空間不足（含 1 GB 緩衝）');
  }
  return { moves, warnings };
}

const hashBuffer = Buffer.alloc(1024 * 1024);
function sha256(file) {
  const before = identity(file);
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(lp(file), 'r');
  try {
    const buf = hashBuffer;
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  if (identity(file).state !== before.state) throw new Error('讀取期間檔案變動：' + file);
  return h.digest('hex');
}

function copyTree(src, dst) {
  const st = fs.lstatSync(lp(src));
  if (st.isDirectory()) {
    fs.mkdirSync(lp(dst)); // 不合併執行期間出現的同名資料夾
    for (const name of fs.readdirSync(lp(src))) copyTree(path.join(src, name), path.join(dst, name));
  } else if (st.isFile() && st.nlink === 1) {
    fs.copyFileSync(lp(src), lp(dst), fs.constants.COPYFILE_EXCL);
    fs.utimesSync(lp(dst), st.atime, st.mtime);
  } else {
    throw new Error('無法跨磁碟保留連結或特殊檔案：' + src);
  }
}

function compare(expected, actual) {
  const dirs = new Set(actual.dirs);
  if (expected.dirs.length !== dirs.size || expected.dirs.some(d => !dirs.has(d))) throw new Error('資料夾清單變動');
  const files = new Map(actual.files.map(f => [f.rel, f]));
  if (expected.files.length !== files.size) throw new Error('檔案數變動');
  for (const f of expected.files) {
    const other = files.get(f.rel);
    if (other?.size !== f.size || other.digest !== f.digest) throw new Error('檔案大小或 SHA-256 不符：' + f.rel);
  }
}

function snapshot(inv) {
  const entries = inv.files.map(f => JSON.stringify([f.rel, f.size, f.digest])).sort();
  return crypto.createHash('sha256').update(JSON.stringify([[...inv.dirs].sort(), entries])).digest('hex');
}

function checkSnapshot(m, inv) {
  if ((m.expected && snapshot(inv) !== m.expected) ||
      (m.expectedFile && (inv.files.length !== 1 || inv.files[0].rel !== '.' || inv.files[0].digest !== m.expectedFile))) {
    throw new Error('還原來源與原始紀錄不符：' + m.from);
  }
}

// 先核對目的檔，最後再查來源。無法鎖住其他應用程式，仍須暫停外部寫入。
function removeVerifiedSource(src, dst, digest, linked = false) {
  checkPath(src);
  checkPath(dst);
  const a = identity(src);
  const b = identity(dst);
  if ((a.id === b.id) !== linked ||
      (digest && (sha256(dst) !== digest || (!linked && sha256(src) !== digest))) ||
      identity(dst).state !== b.state || identity(src).state !== a.state) {
    throw new Error('移除來源前內容或檔案身分已變動：' + src);
  }
  fs.unlinkSync(lp(src));
}

function moveOne(m, { hash }) {
  checkPath(m.from);
  checkPath(m.to);
  verifyDuplicate(m);
  const copy = m.method === 'copy';
  const verify = copy || hash || Boolean(m.duplicateOf || m.expected || m.expectedFile);
  const before = inventory(m.from, verify, copy);
  checkSnapshot(m, before);
  if (before.files.length !== m.files || before.bytes !== m.bytes ||
      (m.duplicateOf && before.files[0]?.digest !== m.sha256)) throw new Error('來源在檢查後變動');
  fs.mkdirSync(lp(path.dirname(m.to)), { recursive: true });
  checkPath(m.to);
  if (exists(m.to)) throw new Error('目的地已存在：' + m.to);
  if (!copy && !before.dirs.length) {
    // rename 可能覆寫剛出現的同名檔。硬連結只會在目標不存在時成功。
    fs.linkSync(lp(m.from), lp(m.to));
    removeVerifiedSource(m.from, m.to, before.files[0].digest, true);
  } else if (!copy) {
    // EXDEV 也停止，禁止未經空間與複製條件檢查就轉為跨磁碟操作。
    fs.renameSync(lp(m.from), lp(m.to));
  } else {
    // 任何失敗都保留現場。只解除已核對檔案的來源路徑，絕不遞迴清除。
    copyTree(m.from, m.to);
    compare(before, inventory(m.to, true));
    compare(before, inventory(m.from, true));
    verifyDuplicate(m);
    for (const f of before.files) {
      const src = path.join(m.from, f.rel);
      const dst = path.join(m.to, f.rel);
      removeVerifiedSource(src, dst, f.digest);
    }
    for (const rel of before.dirs.reverse()) fs.rmdirSync(lp(path.join(m.from, rel)));
  }
  if (exists(m.from)) throw new Error('來源仍存在：' + m.from);
  compare(before, inventory(m.to, verify));
  return { method: copy ? 'copy' : before.dirs.length ? 'rename' : 'link', files: before.files.length,
    bytes: before.bytes, snapshot: verify ? snapshot(before) : undefined };
}

function outerRoots(...roots) {
  const uniq = [];
  for (const r of roots) if (!uniq.some(u => samePath(u, r))) uniq.push(r);
  return uniq.filter(r => !uniq.some(o => isInside(r, o)));
}

function main() {
  let o;
  try {
    o = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`參數錯誤：${err.message}\n\n${HELP}`);
    process.exit(2);
  }
  if (o.help) {
    console.log(HELP);
    return;
  }

  const input = path.resolve(o.plan || o.undo);
  checkPath(input);
  let sourceRoot;
  let targetRoot;
  let rawMoves;
  let manifestPath = o.manifest;
  try {
    if (o.plan) {
      const plan = JSON.parse(fs.readFileSync(o.plan, 'utf8'));
      if (!plan.sourceRoot || !path.isAbsolute(plan.sourceRoot) || (plan.targetRoot != null && !path.isAbsolute(plan.targetRoot))) throw new Error('plan 的 sourceRoot 與選填 targetRoot 須為絕對路徑');
      sourceRoot = path.resolve(plan.sourceRoot);
      targetRoot = path.resolve(plan.targetRoot || plan.sourceRoot);
      rawMoves = plan.moves;
      manifestPath ||= path.join(targetRoot, '垃圾桶', LOG_DIR, `${stamp()}_manifest.json`);
    } else {
      const man = JSON.parse(fs.readFileSync(o.undo, 'utf8'));
      if (!path.isAbsolute(man.targetRoot) || !path.isAbsolute(man.sourceRoot)) throw new Error('移動紀錄須使用絕對路徑');
      if (man.entries.some(e => e.status !== 'ok')) console.warn('注意：僅能還原已完成項目，其餘項目請人工比對來源與目的地。');
      sourceRoot = path.resolve(man.targetRoot);
      targetRoot = path.resolve(man.sourceRoot);
      rawMoves = (man.entries || []).filter(e => e.status === 'ok').reverse().map(e => ({ from: e.to, to: e.from, reason: '還原', expected: e.snapshot, expectedFile: e.sha256 }));
      manifestPath ||= path.join(path.dirname(path.resolve(o.undo)), `${stamp()}_undo_manifest.json`);
    }
  } catch (err) {
    console.error(`讀取失敗：${err.message}`);
    process.exit(1);
  }

  manifestPath = path.resolve(manifestPath);
  const { warnings, moves } = validate(sourceRoot, targetRoot, rawMoves, o, manifestPath, input);
  console.log(`${o.undo ? '還原' : '搬移'}計畫：${moves.length} 項，共 ${moves.reduce((n, m) => n + m.files, 0)} 檔、${fmtBytes(moves.reduce((n, m) => n + m.bytes, 0))}`);
  console.log(`  來源根目錄：${sourceRoot}\n  目標根目錄：${targetRoot}`);
  moves.forEach((m, i) => {
    const size = `${m.files} 檔、${fmtBytes(m.bytes)}`;
    console.log(`  #${i + 1} [${m.method === 'rename' ? '同磁碟移動' : '複製→核對→移除'}] ${size}\n      ${m.from}\n   →  ${m.to}${m.reason ? `\n      理由：${m.reason}` : ''}`);
    if (m.duplicateOf) console.log(`      保留：${m.duplicateOf}（SHA-256 已核對）`);
  });
  for (const w of warnings) console.log(`⚠ ${w}`);
  if (!o.apply) {
    console.log('\n預演完成，未變更任何檔案。確認無誤後加 --apply 執行。');
    return;
  }
  const roots = outerRoots(sourceRoot, targetRoot);
  const totalBefore = roots.reduce((n, r) => n + countTree(r, manifestPath), 0);
  const manifest = { kind: o.undo ? 'undo' : 'apply', createdAt: new Date().toISOString(), sourceRoot, targetRoot, hash: o.hash, entries: [] };
  fs.mkdirSync(lp(path.dirname(manifestPath)), { recursive: true });
  checkPath(manifestPath);
  const write = file => fs.writeFileSync(lp(file), JSON.stringify(manifest, null, 2), { flag: 'wx', mode: 0o600, flush: true });
  write(manifestPath);
  console.log('移動紀錄：' + manifestPath);
  const save = () => {
    const tmp = manifestPath + '.' + crypto.randomUUID() + '.tmp';
    write(tmp);
    fs.renameSync(lp(tmp), lp(manifestPath));
  };

  for (const [i, m] of moves.entries()) {
    const entry = { from: m.from, to: m.to, reason: m.reason, at: new Date().toISOString() };
    if (m.duplicateOf) Object.assign(entry, { duplicateOf: m.duplicateOf, sha256: m.sha256 });
    entry.status = 'pending';
    manifest.entries.push(entry);
    save();
    try {
      Object.assign(entry, moveOne(m, o), { status: 'ok' });
      console.log(`  ✓ #${i + 1} ${entry.files} 檔（${entry.method !== 'copy' ? '同磁碟移動' : '已逐檔核對'}）`);
    } catch (err) {
      Object.assign(entry, { status: 'failed', error: err.message });
      save();
      console.error(`  ✗ #${i + 1} 失敗：${err.message}\n停止後續項目，請核對失敗項目的來源與目的地。移動紀錄：${manifestPath}`);
      process.exit(1);
    }
    save();
  }

  const totalAfter = roots.reduce((n, r) => n + countTree(r, manifestPath), 0);
  manifest.totals = { before: totalBefore, after: totalAfter };
  save();
  if (totalBefore !== totalAfter) {
    console.error(`總檔案數不符：搬移前 ${totalBefore}、搬移後 ${totalAfter}。請檢查移動紀錄：${manifestPath}`);
    process.exit(1);
  }
  console.log(`\n完成：${moves.length} 項，總檔案數 ${totalBefore} → ${totalAfter}（數量一致）`);
  console.log(`移動紀錄：${manifestPath}`);
  console.log(`還原預演：node move-plan.mjs --undo "${manifestPath}"`);
}

try {
  main();
} catch (err) {
  console.error('停止：' + err.message);
  process.exitCode = 1;
}
