#!/usr/bin/env node
// 將已確認要保留的相對路徑轉成隔離計畫。只寫新計畫，不執行搬移。
import fs from 'node:fs';
import path from 'node:path';
import { checkPath } from './paths.mjs';

const help = '用法：node dedupe-plan.mjs <inventory.json> <keepers.json> <新計畫.json>\n' +
  '使用 scan.mjs --project 的報告。keepers.json 為主本相對路徑陣列，每一組選一份，未選的組保持原狀。';

function read(file) {
  checkPath(file);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function main(args) {
  if (args.includes('--help') || args.includes('-h')) return console.log(help);
  if (args.length !== 3) throw new Error(help);
  const [report, choices, out] = args;
  const { root, errors, project, duplicates } = read(report);
  const keepers = read(choices);
  if (!project || !Array.isArray(errors) || errors.length) throw new Error('須使用無讀取錯誤的 --project 盤點');
  if (!Array.isArray(keepers) || !keepers.length) throw new Error('請指定要保留的主本');
  checkPath(root);
  checkPath(out);
  const rel = path.relative(fs.realpathSync.native(root), fs.realpathSync.native(path.dirname(out)));
  if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)) throw new Error('請將計畫放在整理範圍外');

  const candidates = new Map();
  for (const group of duplicates) {
    if (group.verified !== true || group.review !== 'candidate' || !/^[0-9a-f]{64}$/.test(group.sha256)) continue;
    for (const p of group.paths) candidates.set(path.normalize(p), group);
  }
  const now = new Date();
  const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const used = new Set();
  const moves = [];
  for (const choice of keepers) {
    const keep = path.normalize(choice);
    const group = candidates.get(keep);
    if (!group || used.has(group.sha256)) throw new Error('非候選主本或同組重選：' + keep);
    used.add(group.sha256);
    for (const from of group.paths) {
      if (path.isAbsolute(from) || from.split(/[\\/]/).includes('..')) throw new Error('非法相對路徑');
      if (path.normalize(from) === keep) continue;
      moves.push({
        from, to: path.join('垃圾桶', date + '_重複檔', from),
        duplicateOf: keep, sha256: group.sha256, reason: '已指定主本，隔離完全相同的副本',
      });
    }
  }
  if (!moves.length) throw new Error('沒有可隔離的副本');
  fs.writeFileSync(out, JSON.stringify({ sourceRoot: root, moves }, null, 2), { flag: 'wx', mode: 0o600 });
  console.log('已產生計畫：保留 ' + used.size + ' 組主本，待隔離 ' + moves.length + ' 份。尚未搬移，請先預演。');
}

try {
  main(process.argv.slice(2));
} catch (err) {
  console.error('停止：' + err.message);
  process.exitCode = 1;
}
