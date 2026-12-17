// 依盤點輪廓建議整理方法。只看檔數、類型比例、深度與頂層名稱，不讀檔案內容。
// 建議只是起點，最後仍由使用者依用途決定，方法說明見 references/organizing-methods.md。

// 案名線索：中英文關鍵字、年份加序號（2025-003_）、大寫案號（PRJ-1024_）。Win11、2023 這類單純年份或版本不算。
const PROJECT_NAME = /案|客戶|委託|^(?:19|20)\d{2}[-_]\d{2,4}(?:$|[ _-])|^[A-Z]{2,5}-?\d{3,6}(?:$|[ _-])/;
const PROJECT_WORD = /project|client/i;
const INBOX_NAME = /下載|桌面|收件|暫存|未分類|雜項|downloads?|desktop|inbox|unsorted|misc/i;
const MEDIA_NAME = /照片|相片|圖片|影片|相簿|截圖|photos?|pictures?|images?|videos?|camera|dcim|screenshots?/i;

export const METHODS = {
  'code-project': '程式專案：整夾保留，只盤點不重組',
  'client-project': '依客戶／案別：每案一夾，案內依用途分 01_報價與合約、02_文件與往來…',
  'date-archive': '依日期歸檔：年／年-月，適合照片、影片、截圖、掃描件',
  'inbox-triage': '收件匣分流（GTD）：散落檔先逐一決定去處，再定期清空',
  'para': 'PARA：進行中專案／長期責任／參考資源／封存，依可行動程度分四區',
  'johnny-decimal': 'Johnny.Decimal：10 區 × 10 類加編號，適合要長期維護、常互相引用的大型目錄',
};

// profile 由 scan.mjs 計算；kinds 為各類檔數。
export function adviseMethods(profile) {
  const { files, rootFiles, topDirs, maxDepth, deepFiles, longPaths, kinds, rootName = '', topNames = [], projectRootIsSelf } = profile;
  const share = k => (files ? (kinds[k] || 0) / files : 0);
  const suggestions = [];
  const add = (method, why) => suggestions.push({ method, label: METHODS[method], why });

  if (projectRootIsSelf) {
    add('code-project', '掃描根目錄本身是程式專案，重組會破壞相對路徑與建置設定');
    return { suggestions, notes: [] };
  }
  const projectDirs = topNames.filter(n => PROJECT_NAME.test(n) || PROJECT_WORD.test(n)).length;
  // 照片為主的目錄裡「影片專案」這類夾名多半是作品，不是客戶案件。
  if (share('media') < 0.5 && (projectDirs >= 2 || (projectDirs >= 1 && share('document') >= 0.4))) {
    add('client-project', `頂層有 ${projectDirs} 個像案名或客戶的資料夾`);
  }
  if (share('media') >= 0.5 || MEDIA_NAME.test(rootName)) {
    add('date-archive', `照片／影片占 ${Math.round(share('media') * 100)}%，時間是最不會歧義的分類軸`);
  }
  if (rootFiles >= 20 || INBOX_NAME.test(rootName)) {
    add('inbox-triage', `根目錄散落 ${rootFiles} 個檔案，先分流再談結構`);
    // 下載、桌面本質是收件匣：先分流，日期歸檔等方法用在分流後的去處。
    if (INBOX_NAME.test(rootName)) suggestions.unshift(suggestions.pop());
  }
  const mixed = !['document', 'media', 'code', 'installer', 'archive'].some(k => share(k) >= 0.6);
  if (mixed && files >= 50 && !suggestions.some(s => s.method === 'client-project')) {
    add('para', '內容混雜工作與個人資料，依「現在要不要用」分區最容易維持');
  }
  if (topDirs > 10 || (files >= 2000 && maxDepth >= 5)) {
    add('johnny-decimal', `頂層 ${topDirs} 個資料夾、最深 ${maxDepth} 層，需要固定編號才找得回來`);
  }
  if (!suggestions.length) add(files < 50 ? 'inbox-triage' : 'para', '沒有明顯特徵，先用最通用的方式');

  const notes = [];
  if (topDirs > 7) notes.push(`頂層 ${topDirs} 個資料夾，建議收斂到 4–7 個`);
  if (deepFiles) notes.push(`${deepFiles} 個檔案深於 4 層，考慮攤平`);
  if (longPaths) notes.push(`${longPaths} 個路徑超過 200 字元，搬移或同步可能失敗`);
  if (share('installer') >= 0.2) notes.push('安裝檔比例高，多半可在確認後隔離');
  return { suggestions, notes };
}
