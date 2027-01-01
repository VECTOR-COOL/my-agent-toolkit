// 全庫測試：裝相依套件 → 跑所有 *.test.mjs（不含第三方 skills/）→ 發布檢查。
// 雲端或本機任何目錄都可執行：node .agents/skills/my-plugin-release/scripts/cloud-test.mjs
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import path from 'node:path';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
process.chdir(git('rev-parse', '--show-toplevel'));
const tracked = (...patterns) =>
  git('ls-files', '--', ...patterns, ':!skills').split('\n').filter(Boolean);

const packages = tracked('*package-lock.json').map(lock => path.posix.dirname(lock));
for (const dir of packages) {
  console.log(`\n== npm ci：${dir}`);
  execSync('npm ci --ignore-scripts --no-audit --no-fund', { cwd: dir, stdio: 'inherit' });
}

// 有 package.json 的專案測試依賴自己的工作目錄，要在該目錄執行。
const all = tracked('*.test.mjs');
const inPackage = dir => all.filter(file => file.startsWith(`${dir}/`));
const groups = [['.', all.filter(file => !packages.some(dir => file.startsWith(`${dir}/`)))],
  ...packages.map(dir => [dir, inPackage(dir).map(file => path.posix.relative(dir, file))])];
let testsOk = true;
for (const [dir, files] of groups) {
  if (!files.length) continue;
  console.log(`\n== node --test：${dir}（${files.length} 檔）`);
  if (spawnSync(process.execPath, ['--test', ...files], { cwd: dir, stdio: 'inherit' }).status !== 0) testsOk = false;
}

console.log('\n== check-release');
const release = spawnSync(process.execPath, ['my-plugins/my-workflow/scripts/check-release.mjs'], { stdio: 'inherit' });

const ok = testsOk && release.status === 0;
console.log(`\ncommit ${git('rev-parse', '--short', 'HEAD')}／Node ${process.version}／${ok ? '全部通過' : '有失敗'}`);
process.exit(ok ? 0 : 1);
