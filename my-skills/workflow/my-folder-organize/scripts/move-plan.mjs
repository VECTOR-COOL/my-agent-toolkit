#!/usr/bin/env node
// 依搬移計畫安全移動：預設只預演；--apply 才動手，逐項驗證並寫移動紀錄（manifest），可用 --undo 還原。
// 只做「移動」：同磁碟用 rename；跨磁碟先複製、逐檔核對，全數相符才移除來源。從不覆寫、從不清空垃圾桶。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const HELP = `用法：
  node move-plan.mjs --plan <plan.json>                 預演（不變更任何檔案）
  node move-plan.mjs --plan <plan.json> --apply         執行並寫移動紀錄
  node move-plan.mjs --undo <manifest.json> [--apply]   依移動紀錄反向還原（預設預演）

選項：
  --manifest <檔案>  移動紀錄路徑（預設：<targetRoot>/垃圾桶/_整理紀錄/<時間>_manifest.json）
  --hash             跨磁碟複製時，另以 SHA-256 逐檔比對內容（較慢，重要資料建議開）
  --force-copy       同磁碟也改用「複製→核對→移除」（測試用）
  -h, --help         顯示說明

plan.json 格式：
  {
    "sourceRoot": "D:\\\\舊資料",
    "targetRoot": "C:\\\\Users\\\\me\\\\Desktop\\\\整理",   // 省略＝原地整理（同 sourceRoot）
    "moves": [
      { "from": "技術/舊框架", "to": "垃圾桶/2026-12-15_技術_過時/舊框架", "reason": "已停止維護" }
    ]
  }
  from 相對於 sourceRoot、to 相對於 targetRoot（也可寫絕對路徑，但必須在根目錄內）。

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
const volumeOf = p => norm(path.parse(path.resolve(p)).root);
const exists = p => {
  try {
    fs.lstatSync(lp(p));
    return true;
  } catch {
    return false;
  }
};
const fmtBytes = n => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`);
const stamp = () => {
  const d = new Date();
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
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

// 列出某路徑（檔或夾）底下所有檔案：相對路徑與大小；連結另列，不跟隨。
function inventory(p) {
  const files = [];
  const links = [];
  const st = fs.lstatSync(lp(p));
  if (st.isSymbolicLink()) return { files, links: ['.'], bytes: 0 };
  if (st.isFile()) return { files: [{ rel: '.', size: st.size }], links, bytes: st.size };
  const stack = [p];
  while (stack.length) {
    const dir = stack.pop();
    for (const e of fs.readdirSync(lp(dir), { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const s = fs.lstatSync(lp(full));
      const rel = path.relative(p, full);
      if (s.isSymbolicLink()) links.push(rel);
      else if (s.isDirectory()) stack.push(full);
      else if (s.isFile()) files.push({ rel, size: s.size });
    }
  }
  return { files, links, bytes: files.reduce((n, f) => n + f.size, 0) };
}

function countTree(root) {
  if (!exists(root)) return 0;
  let n = 0;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const e of fs.readdirSync(lp(dir), { withFileTypes: true })) {
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (e.name !== LOG_DIR) stack.push(path.join(dir, e.name));
      } else if (e.isFile()) n++;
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

function validate(sourceRoot, targetRoot, rawMoves, { forceCopy }) {
  const errors = [];
  const warnings = [];
  const moves = [];
  if (!exists(sourceRoot) || !fs.lstatSync(lp(sourceRoot)).isDirectory()) errors.push(`sourceRoot 不存在或不是資料夾：${sourceRoot}`);
  if (exists(targetRoot) && !fs.lstatSync(lp(targetRoot)).isDirectory()) errors.push(`targetRoot 不是資料夾：${targetRoot}`);
  if (!Array.isArray(rawMoves) || rawMoves.length === 0) errors.push('moves 為空');
  if (errors.length) return { errors, warnings, moves };

  rawMoves.forEach((m, i) => {
    const tag = `#${i + 1}`;
    if (!m || typeof m.from !== 'string' || typeof m.to !== 'string') {
      errors.push(`${tag} 缺少 from 或 to`);
      return;
    }
    const from = resolveIn(sourceRoot, m.from);
    const to = resolveIn(targetRoot, m.to);
    const item = { from, to, reason: m.reason || '' };
    if (!isInside(from, sourceRoot)) errors.push(`${tag} from 不在 sourceRoot 內：${from}`);
    if (!isInside(to, targetRoot)) errors.push(`${tag} to 不在 targetRoot 內：${to}`);
    if (samePath(from, targetRoot) || isInside(targetRoot, from)) errors.push(`${tag} from 是 targetRoot 本身或其上層：${from}`);
    if (isInside(to, from) || samePath(to, from)) errors.push(`${tag} to 位於 from 之內：${to}`);
    if (!exists(from)) errors.push(`${tag} from 不存在：${from}`);
    else if (fs.lstatSync(lp(from)).isSymbolicLink()) errors.push(`${tag} from 是連結／junction，請手動處理：${from}`);
    if (exists(to)) errors.push(`${tag} 目的地已存在（不覆寫）：${to}`);
    else {
      const anc = nearestExisting(path.dirname(to));
      if (anc && !fs.lstatSync(lp(anc)).isDirectory()) errors.push(`${tag} 目的地上層是檔案：${anc}`);
    }
    if (to.length > 250) warnings.push(`${tag} 目的地路徑 ${to.length} 字元，部分程式可能無法開啟，建議縮短資料夾名稱`);
    item.method = !forceCopy && volumeOf(from) === volumeOf(to) ? 'rename' : 'copy';
    moves.push(item);
  });

  for (let i = 0; i < moves.length; i++) {
    for (let j = 0; j < moves.length; j++) {
      if (i === j) continue;
      const a = moves[i];
      const b = moves[j];
      if (i < j && samePath(a.to, b.to)) errors.push(`#${i + 1} 與 #${j + 1} 目的地相同`);
      if (i < j && samePath(a.from, b.from)) errors.push(`#${i + 1} 與 #${j + 1} 來源相同`);
      if (isInside(a.from, b.from)) errors.push(`#${i + 1} 的來源位於 #${j + 1} 的來源之內（重疊）`);
      if (isInside(a.to, b.from) || isInside(a.to, b.to)) errors.push(`#${i + 1} 的目的地位於 #${j + 1} 的來源或目的地之內`);
    }
  }
  if (errors.length) return { errors, warnings, moves };

  let copyBytes = 0;
  for (const [i, m] of moves.entries()) {
    try {
      const inv = inventory(m.from);
      m.files = inv.files.length;
      m.bytes = inv.bytes;
      if (inv.links.length) {
        if (m.method === 'copy') errors.push(`#${i + 1} 內含 ${inv.links.length} 個連結／junction，跨磁碟無法安全複製：${inv.links.slice(0, 3).join(', ')}`);
        else warnings.push(`#${i + 1} 內含 ${inv.links.length} 個連結／junction，同磁碟搬移會原樣保留、不跟隨`);
      }
      if (m.method === 'copy') copyBytes += inv.bytes;
    } catch (err) {
      errors.push(`#${i + 1} 無法讀取來源（${err.code || err.message}）：${m.from}`);
    }
  }
  if (copyBytes > 0) {
    const anc = nearestExisting(targetRoot);
    const sf = fs.statfsSync(anc);
    const free = sf.bavail * sf.bsize;
    const need = copyBytes + 1024 ** 3;
    if (free < need) errors.push(`目的磁碟空間不足：可用 ${fmtBytes(free)}，需要 ${fmtBytes(need)}（含 1 GB 緩衝）`);
  }
  return { errors, warnings, moves };
}

function sha256(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(lp(file), 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}

function copyTree(src, dst) {
  const st = fs.lstatSync(lp(src));
  if (st.isSymbolicLink()) throw new Error(`遇到連結，停止：${src}`);
  if (st.isDirectory()) {
    fs.mkdirSync(lp(dst), { recursive: true });
    for (const e of fs.readdirSync(lp(src))) copyTree(path.join(src, e), path.join(dst, e));
  } else {
    fs.copyFileSync(lp(src), lp(dst), fs.constants.COPYFILE_EXCL);
    try {
      fs.utimesSync(lp(dst), st.atime, st.mtime);
    } catch {
      // 時間戳保留失敗不影響內容
    }
  }
}

function sameInventory(a, b) {
  if (a.files.length !== b.files.length) return `檔案數不符（${a.files.length} ≠ ${b.files.length}）`;
  const map = new Map(b.files.map(f => [norm(f.rel), f.size]));
  for (const f of a.files) {
    if (!map.has(norm(f.rel))) return `缺少檔案：${f.rel}`;
    if (map.get(norm(f.rel)) !== f.size) return `大小不符：${f.rel}`;
  }
  return null;
}

function moveOne(m, { hash }) {
  const before = inventory(m.from);
  fs.mkdirSync(lp(path.dirname(m.to)), { recursive: true });
  let method = m.method;
  if (method === 'rename') {
    try {
      fs.renameSync(lp(m.from), lp(m.to));
    } catch (err) {
      if (err.code !== 'EXDEV') throw err;
      method = 'copy';
    }
  }
  if (method === 'copy') {
    try {
      copyTree(m.from, m.to);
      const after = inventory(m.to);
      const diff = sameInventory(before, after);
      if (diff) throw new Error(`複製後核對失敗：${diff}`);
      if (hash) {
        for (const f of before.files) {
          const s = f.rel === '.' ? m.from : path.join(m.from, f.rel);
          const d = f.rel === '.' ? m.to : path.join(m.to, f.rel);
          if (sha256(s) !== sha256(d)) throw new Error(`SHA-256 不符：${f.rel}`);
        }
      }
    } catch (err) {
      // 來源完好；只移除本次自己建立的不完整副本
      if (exists(m.to)) fs.rmSync(lp(m.to), { recursive: true, force: true });
      throw err;
    }
    fs.rmSync(lp(m.from), { recursive: true });
  }
  if (exists(m.from)) throw new Error(`來源仍存在：${m.from}`);
  const diff = sameInventory(before, inventory(m.to));
  if (diff) throw new Error(`搬移後核對失敗：${diff}`);
  return { method, files: before.files.length, bytes: before.bytes };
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

  let sourceRoot;
  let targetRoot;
  let rawMoves;
  let manifestPath = o.manifest;
  try {
    if (o.plan) {
      const plan = JSON.parse(fs.readFileSync(o.plan, 'utf8'));
      if (!plan.sourceRoot) throw new Error('plan 缺少 sourceRoot');
      sourceRoot = path.resolve(plan.sourceRoot);
      targetRoot = path.resolve(plan.targetRoot || plan.sourceRoot);
      rawMoves = plan.moves;
      manifestPath ||= path.join(targetRoot, '垃圾桶', LOG_DIR, `${stamp()}_manifest.json`);
    } else {
      const man = JSON.parse(fs.readFileSync(o.undo, 'utf8'));
      sourceRoot = path.resolve(man.targetRoot);
      targetRoot = path.resolve(man.sourceRoot);
      rawMoves = (man.entries || []).filter(e => e.status === 'ok').reverse().map(e => ({ from: e.to, to: e.from, reason: '還原' }));
      manifestPath ||= path.join(path.dirname(path.resolve(o.undo)), `${stamp()}_undo_manifest.json`);
    }
  } catch (err) {
    console.error(`讀取失敗：${err.message}`);
    process.exit(1);
  }

  const { errors, warnings, moves } = validate(sourceRoot, targetRoot, rawMoves, o);
  moves.forEach((m, i) => {
    if (samePath(manifestPath, m.to) || isInside(manifestPath, m.to)) errors.push(`#${i + 1} 目的地與移動紀錄位置衝突，請改用 --manifest 指定別處`);
  });
  console.log(`${o.undo ? '還原' : '搬移'}計畫：${moves.length} 項`);
  console.log(`  來源根目錄：${sourceRoot}\n  目標根目錄：${targetRoot}`);
  moves.forEach((m, i) => {
    const size = m.files !== undefined ? `${m.files} 檔、${fmtBytes(m.bytes)}` : '?';
    console.log(`  #${i + 1} [${m.method === 'rename' ? '同磁碟移動' : '複製→核對→移除'}] ${size}\n      ${m.from}\n   →  ${m.to}${m.reason ? `\n      理由：${m.reason}` : ''}`);
  });
  for (const w of warnings) console.log(`⚠ ${w}`);
  if (errors.length) {
    console.error('\n驗證失敗，未變更任何檔案：');
    for (const e of errors) console.error(`  ✗ ${e}`);
    process.exit(1);
  }
  if (!o.apply) {
    console.log('\n預演完成，未變更任何檔案。確認無誤後加 --apply 執行。');
    return;
  }
  if (exists(manifestPath)) {
    console.error(`移動紀錄已存在（不覆寫）：${manifestPath}`);
    process.exit(1);
  }

  const roots = outerRoots(sourceRoot, targetRoot);
  const totalBefore = roots.reduce((n, r) => n + countTree(r), 0);
  const manifest = { kind: o.undo ? 'undo' : 'apply', createdAt: new Date().toISOString(), sourceRoot, targetRoot, hash: o.hash, entries: [] };
  const save = () => {
    fs.mkdirSync(lp(path.dirname(manifestPath)), { recursive: true });
    fs.writeFileSync(lp(manifestPath), JSON.stringify(manifest, null, 2));
  };
  save();

  for (const [i, m] of moves.entries()) {
    const entry = { from: m.from, to: m.to, reason: m.reason, at: new Date().toISOString() };
    try {
      Object.assign(entry, moveOne(m, o), { status: 'ok' });
      manifest.entries.push(entry);
      save();
      console.log(`  ✓ #${i + 1} ${entry.files} 檔（${entry.method === 'rename' ? '同磁碟移動' : '已逐檔核對'}）`);
    } catch (err) {
      Object.assign(entry, { status: 'failed', error: err.message });
      manifest.entries.push(entry);
      save();
      console.error(`  ✗ #${i + 1} 失敗：${err.message}\n停止後續項目。已完成的項目記在：${manifestPath}`);
      process.exit(1);
    }
  }

  const totalAfter = roots.reduce((n, r) => n + countTree(r), 0);
  manifest.totals = { before: totalBefore, after: totalAfter };
  save();
  if (totalBefore !== totalAfter) {
    console.error(`總檔案數不符：搬移前 ${totalBefore}、搬移後 ${totalAfter}。請檢查移動紀錄：${manifestPath}`);
    process.exit(1);
  }
  console.log(`\n完成：${moves.length} 項，總檔案數 ${totalBefore} → ${totalAfter}（零遺失）`);
  console.log(`移動紀錄：${manifestPath}`);
  console.log(`還原指令：node move-plan.mjs --undo "${manifestPath}" --apply`);
}

main();
