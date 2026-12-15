import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { wordpress, WordPressError, siteUrl } from '../src/wordpress.mjs';

const name = 'my-wordpress-rest';
const legacyName = 'wordpress-rest';
const home = resolve(process.env.CODEX_HOME || join(homedir(), '.codex'));
const root = join(home, name);
const legacySettings = join(home, legacyName, 'connection.json');

// Match only registrations created by this installer, not unrelated servers
// that happen to use the same name.
function ownsRegistration(entry, directory, settings) {
  const transport = entry?.transport;
  if (transport?.type !== 'stdio' || transport.args?.length !== 2 ||
      transport.args[1] !== settings || typeof transport.args[0] !== 'string') return false;
  const runtime = dirname(dirname(transport.args[0]));
  return dirname(runtime) === directory && /^runtime-[a-zA-Z0-9]{6}$/.test(basename(runtime)) &&
    transport.args[0] === join(runtime, 'src', 'codex.mjs');
}
const windows = process.platform === 'win32';
const help = `node scripts/install-codex.mjs [--site https://example.org] [--dry-run] [--force]
  預設在終端機輸入三項資料，驗證成功後註冊 Codex stdio 工具。
  --site              預填 WordPress 網址
  --register-only     只註冊或更新工具，網址可略過，不輸入或驗證帳密
  --dry-run           檢查 Codex 和安裝位置，不寫入或連線
  --force             重新設定本程式已註冊的連線
  --help              顯示說明`;

function run(command, args, cwd) {
  const options = { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
  if (!windows) return execFileSync(command, args, options);
  // npm and codex may be .cmd shims. Keep paths out of the shell program.
  const env = { ...process.env };
  const quoted = args.map((value, i) => {
    env['WP_ARG_' + i] = value;
    return '"%WP_ARG_' + i + '%"';
  });
  return execFileSync('cmd.exe', ['/d', '/v:off', '/s', '/c', [command, ...quoted].join(' ')],
    { ...options, env, windowsVerbatimArguments: true });
}

async function prompt(site) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new WordPressError('請在自己的互動終端機執行，勿透過對話輸入帳密。');
  }
  let hidden = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  rl.on('SIGINT', () => process.exit(130));
  try {
    console.log('WordPress → Codex  |  唯讀連線');
    console.log('驗證成功後，帳密會以明文保存在個人設定檔 ' + settings);
    site = siteUrl((await rl.question(site ? '網站網址 [' + site + ']：' : 'HTTPS 網站網址：')).trim() || site);
    console.log('將只傳送到 ' + site);
    const username = (await rl.question('WordPress 帳號：')).trim();
    process.stdout.write('應用程式密碼（可含空格，輸入隱藏）：');
    hidden = true;
    const password = await rl.question('');
    console.log();
    const config = { site, username, password };
    await wordpress(config).verify();
    return config;
  } finally {
    rl.close();
  }
}

async function install() {
  const { values } = parseArgs({ options: {
    site: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    force: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, 'register-only': { type: 'boolean' },
  } });
  if (values.help) return console.log(help);
  const site = values.site === undefined ? undefined : siteUrl(values.site);
  let entries;
  try {
    entries = JSON.parse(run('codex', ['mcp', 'list', '--json']));
  } catch {
    throw new WordPressError('無法讀取 codex mcp list，請確認已安裝 Codex CLI 並可在終端機執行。');
  }
  const current = entries.find(entry => entry.name === name);
  const legacy = entries.find(entry => entry.name === legacyName);
  const migrating = ownsRegistration(legacy, join(home, legacyName), legacySettings);
  // Keep a single credentials file across upgrades. Fresh installs use the new directory.
  const settings = ownsRegistration(current, root, legacySettings) || (!current && migrating)
    ? legacySettings : join(root, 'connection.json');
  if (current && !ownsRegistration(current, root, settings)) {
    throw new WordPressError('已有其他 my-wordpress-rest 連接器，未覆寫。');
  }
  if (values['dry-run']) return console.log({ name, site, root, registered: !!current });
  const existing = existsSync(settings) ? JSON.parse(readFileSync(settings, 'utf8')) : undefined;
  let config;
  if (values['register-only']) {
    // Never associate saved credentials with a new destination during an upgrade.
    if (!existing || (values.force && Object.keys(existing).every(key => key === 'site'))) {
      config = { site };
    } else if (site && site !== existing.site) {
      throw new WordPressError('已有設定，未變更網址。請使用 --force 互動設定並重新驗證。');
    }
  } else {
    if (existing?.password && !values.force) throw new WordPressError('已有連線資料。如要更換請加 --force。');
    config = await prompt(site ?? (existing?.site && !existing.password ? siteUrl(existing.site) : undefined));
  }
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const runtime = mkdtempSync(join(root, 'runtime-'));
  mkdirSync(join(runtime, 'src'));
  for (const file of ['package.json', 'package-lock.json', 'src/codex.mjs',
    'src/connect.mjs', 'src/connect.html', 'src/connect.js',
    'src/credentials.mjs', 'src/wordpress.mjs', 'src/tools.mjs']) {
    copyFileSync(new URL('../' + file, import.meta.url), join(runtime, file));
  }
  console.log('安裝 Codex 連接器相依套件…');
  try {
    run('npm', ['ci', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund'], runtime);
  } catch {
    throw new WordPressError('npm ci 失敗，請確認已安裝 npm 並可連線到 npm registry。');
  }
  const entry = join(runtime, 'src', 'codex.mjs');
  run('codex', ['mcp', 'add', name, '--', process.execPath, entry, settings]);
  const installed = JSON.parse(run('codex', ['mcp', 'get', name, '--json']));
  if (!installed.enabled || installed.transport.args[0] !== entry || installed.transport.args[1] !== settings) {
    throw new WordPressError('Codex 註冊結果不符，未儲存帳密。');
  }
  if (config) {
    const pending = join(runtime, 'connection.tmp');
    writeFileSync(pending, JSON.stringify(config), { mode: 0o600, flag: 'wx' });
    renameSync(pending, settings);
  }
  if (migrating && settings === legacySettings) {
    const previous = JSON.parse(run('codex', ['mcp', 'get', legacyName, '--json']));
    if (ownsRegistration(previous, join(home, legacyName), legacySettings)) {
      run('codex', ['mcp', 'remove', legacyName]);
    }
  }
  console.log(values['register-only'] ? '已註冊工具，尚未驗證 WordPress。' : 'WordPress 驗證成功，已註冊 my-wordpress-rest。');
  console.log(values['register-only'] && !existing?.password
    ? '請在此電腦的 Codex 開啟新對話，要求「連接 WordPress」，依授權視窗提示輸入。'
    : '請在此電腦的 Codex 開啟新對話，要求使用 my-wordpress-rest 驗證連線。');
}

install().catch(error => {
  console.error(error instanceof WordPressError ? error.message : '安裝失敗。請用 --help 查看用法並檢查設定目錄權限。');
  process.exitCode = 1;
});
