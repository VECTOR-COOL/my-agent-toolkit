// 名稱和位置只提供分類線索，內容相同與否由 scan.mjs 的全檔雜湊判定。
import path from 'node:path';

const BACKUP = /備份|備分|快照|backup|back[-_ ]up|snapshot|(?:^|[._ -])(?:dump|bak)(?:$|[._ -])|\.(?:bak|old|sql|dump|wpress|db|sqlite3?)(?:\.(?:gz|zip|7z|xz|bz2))?$/i;
const QUOTE = /報價|估價|詢價|合約|契約|合同|發票|請款|收據|帳單|預算|財報|憑證|quotation|quote|estimate|contract|invoice|budget/i;
const DELIVERY = /交付|交件|交稿|送審|已送|簽核|簽回|驗收|發佈|發布|完稿|定稿|deliver(?:y|ed|ables?)|signed|approved/i;
const REFERENCE = /參考|範例|範本|素材|靈感|references?|samples?|templates?|inspiration/i;
const DOCUMENT = /文件|往來|紀錄|記錄|會議|需求|規格|企劃|提案|簡報|報告|說明|筆記|proposal|meeting|report|\.(?:txt|md|rtf|eml|msg|xmind)$/i;
const HISTORY = /歷史|舊版|歷代|歷次|封存|history|(?:^|[._ -])(?:old|archive)(?:$|[._ -])/i;

function categoryOf(parts, isDocument, isCode) {
  if (parts.some(x => BACKUP.test(x))) return '備份';
  if (parts.some(x => QUOTE.test(x))) return '報價與合約';
  if (parts.some(x => DELIVERY.test(x))) return '交付成果';
  if (parts.some(x => REFERENCE.test(x))) return '參考資料';
  if (isDocument || parts.some(x => DOCUMENT.test(x))) return '文件與往來';
  return isCode ? '程式專案' : '待確認';
}

// 僅去掉首尾可辨識的標記。中間的客戶代號、年份、數字一律保留。
const DATE = /(?:19|20)\d{2}[-._]?(?:0[1-9]|1[0-2])[-._]?(?:0[1-9]|[12]\d|3[01])/;
const VERSION = /(?:v(?:er(?:sion)?)?|rev(?:ision)?)[._ -]?\d+(?:\.\d+)*|第?\d+版|初稿|草稿|修訂(?:版)?|修改(?:版)?|新版|舊版|定稿|最終(?:版)?|正式版|final\d*|draft\d*/i;
const COPY = /(?:複製|拷貝|副本|copy)(?:[ _-]?\d+)?|\(\d+\)/i;
const VERSION_FOLDER = new RegExp('(?:^|[ _.-])(?:' + VERSION.source + '|' + DATE.source + ')(?:$|[ _.-])', 'i');
const PREFIX = new RegExp('^(?:' + [DATE, VERSION, COPY].map(x => x.source).join('|') + ')[ _.-]+', 'i');
const SUFFIX = new RegExp('[ _.-]*(?:' + [DATE, VERSION, COPY].map(x => x.source).join('|') + ')$', 'i');

function seriesName(rel) {
  let name = path.parse(rel).name.normalize('NFKC').toLowerCase().trim();
  const versions = [];
  for (;;) {
    const match = name.match(PREFIX) || name.match(SUFFIX);
    if (!match) break;
    const tag = match[0].replace(/^[ _.-]+|[ _.-]+$/g, '');
    if (!COPY.test(tag)) versions.push(tag);
    name = name.replace(match[0], '').trim();
  }
  return { name, version: versions.join(' ') };
}

// 用祖先目錄集合查成組單位，避免逐檔重掃所有專案與壓縮包。
function bundleLookup(units) {
  const paired = new Set(units.archivePairs.map(p => p.toLowerCase()));
  const directories = new Set(paired);
  const pages = new Set();
  for (const stem of units.htmlBundles) {
    const name = stem.toLowerCase();
    directories.add(name + '.files');
    directories.add(name + '_files');
    pages.add(name + '.htm');
    pages.add(name + '.html');
  }
  return rel => {
    const key = rel.toLowerCase();
    if (pages.has(key) || paired.has(key.slice(0, -path.extname(key).length))) return true;
    for (let dir = path.dirname(key); dir !== '.'; dir = path.dirname(dir)) {
      if (directories.has(dir)) return true;
    }
    return false;
  };
}

export function analyzeProject(result, files) {
  const { root, units, duplicates } = result;
  const isBundle = bundleLookup(units);
  const items = new Map();
  const categories = {};
  const families = new Map();
  const verified = new Map();
  for (const group of duplicates) {
    if (group.verified) for (const rel of group.paths) verified.set(rel, group.sha256);
  }

  for (const f of files) {
    const parts = [path.basename(root), ...f.rel.split(path.sep)];
    const category = categoryOf(parts, f.document, f.code);
    categories[category] = (categories[category] ?? 0) + 1;
    const { name, version } = seriesName(f.rel);
    const protections = [];
    if (!['文件與往來', '參考資料'].includes(category)) protections.push(category);
    if (f.code && category !== '程式專案') protections.push('程式專案');
    if (f.sensitive) protections.push('敏感檔名');
    if (f.media) protections.push('個人媒體或原檔');
    if (f.archive) protections.push('壓縮檔');
    if (f.hardlink) protections.push('硬連結');
    if (f.special) protections.push('系統、暫存或空檔');
    if (isBundle(f.rel)) protections.push('成組單位');
    if (version || parts.some(x => HISTORY.test(x)) || parts.slice(0, -1).some(x => VERSION_FOLDER.test(x))) {
      protections.push('版本或歷史紀錄');
    }
    const item = { path: f.rel, category, protections };
    if (version) item.version = version;
    items.set(f.rel, item);
    if (!name || f.sensitive) continue;
    const directory = path.dirname(f.rel);
    const key = directory + '\0' + name;
    if (!families.has(key)) families.set(key, { directory, name, paths: [] });
    families.get(key).paths.push(f.rel);
  }

  const series = [];
  for (const family of families.values()) {
    const paths = family.paths;
    if (paths.length < 2) continue;
    // 同一格式只有副本標記、全檔也相同，才可單獨列為去重候選。
    const digest = verified.get(paths[0]);
    const ext = path.extname(paths[0]).toLowerCase();
    if (digest && paths.every(p => verified.get(p) === digest && path.extname(p).toLowerCase() === ext && !items.get(p).version)) continue;
    series.push(family);
    for (const rel of paths) items.get(rel).protections.push('疑似同系列文件');
  }

  const summary = { verifiedGroups: 0, unverifiedGroups: 0, protectedGroups: 0, candidateGroups: 0, duplicateBytes: 0 };
  for (const group of duplicates) {
    const { paths, bytes } = group;
    if (!group.verified) {
      group.review = 'unverified';
      summary.unverifiedGroups++;
      continue;
    }
    summary.verifiedGroups++;
    const first = paths[0];
    const reasons = new Set();
    if (result.errors.length) reasons.add('盤點不完整');
    for (const p of paths) {
      for (const reason of items.get(p).protections) reasons.add(reason);
      if (path.dirname(p) !== path.dirname(first)) reasons.add('跨目錄');
      if (path.extname(p).toLowerCase() !== path.extname(first).toLowerCase()) reasons.add('不同格式');
      if (items.get(p).category !== items.get(first).category) reasons.add('不同用途');
    }
    if (reasons.size) {
      group.review = 'protected';
      group.reasons = [...reasons];
      summary.protectedGroups++;
    } else {
      group.review = 'candidate';
      summary.candidateGroups++;
      summary.duplicateBytes += (paths.length - 1) * bytes;
    }
  }
  return { items: [...items.values()], categories, series, summary };
}
