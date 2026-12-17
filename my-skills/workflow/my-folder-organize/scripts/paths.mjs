import fs from 'node:fs';
import path from 'node:path';

const markers = new Set(['.git', 'package.json', 'composer.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'cargo.toml', 'wp-config.php']);
export const isProjectMarker = name => markers.has(name.toLowerCase()) || /\.(sln|csproj)$/i.test(name);

export function statIfPresent(file) {
  // 只允許 ENOENT，不能把拒絕存取當作不存在。
  return fs.lstatSync(path.toNamespacedPath(file), { throwIfNoEntry: false });
}

// 檢查既有的每一層，包含傳入的根目錄之前的祖先。允許尚未建立的末段。
export function checkPath(file) {
  const abs = path.resolve(file);
  let current = path.parse(abs).root;
  const parts = abs.slice(current.length).split(path.sep).filter(Boolean);
  if (process.platform === 'win32' && (/^\\\\[?.]\\/.test(abs) ||
      parts.some(part => /[:*?"<>|]|[. ]$/.test(part) || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part)))) {
    throw new Error('不支援 Windows 特殊路徑或裝置名稱：' + file);
  }
  for (const part of parts) {
    current = path.join(current, part);
    const st = statIfPresent(current);
    if (!st) break;
    if (st.isSymbolicLink()) throw new Error('路徑包含連結／junction：' + current);
    if (current !== abs && !st.isDirectory()) throw new Error('路徑上層不是目錄：' + current);
  }
}
