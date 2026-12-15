import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import plugin from '../plugin.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };

const manifest = {
  manifest_version: '0.3',
  name: plugin.name,
  display_name: plugin.extensions['com.openai'].interface.displayName,
  description: plugin.description,
  author: plugin.author,
  version: pkg.version,
  compatibility: { runtimes: { node: pkg.engines.node } },
  server: {
    type: 'node',
    entry_point: 'src/server.mjs',
    mcp_config: {
      command: 'node',
      args: ['${__dirname}/src/server.mjs'],
      env: {
        WP_URL: '${user_config.site}',
        WP_USERNAME: '${user_config.username}',
        WP_APPLICATION_PASSWORD: '${user_config.password}',
      },
    },
  },
  user_config: {
    site: { type: 'string', title: '網站網址', description: 'WordPress 的 HTTPS 網址，可含子目錄。', required: true },
    username: { type: 'string', title: '帳號', description: 'WordPress 使用者名稱。', required: true },
    password: {
      type: 'string', title: '應用程式密碼', description: '可直接貼上含空格的應用程式密碼。',
      required: true, sensitive: true,
    },
  },
};

const files = ['package.json', 'package-lock.json', 'src/server.mjs', 'src/tools.mjs',
  'src/credentials.mjs', 'src/wordpress.mjs', 'src/http.mjs', 'src/oauth.mjs'];

if (process.argv.includes('--help')) {
  console.log('npm run bundle [-- --dry-run]  產生獨立 MCPB 安裝包，每次建立新的 dist 子目錄。');
} else if (process.argv.includes('--dry-run')) {
  console.log({ manifest, files });
} else {
  // Stage only the runtime and its locked dependencies. Never copy a local .env.
  mkdirSync('dist', { recursive: true });
  const output = mkdtempSync(resolve('dist/bundle-'));
  const stage = join(output, 'package');
  mkdirSync(join(stage, 'src'), { recursive: true });
  for (const file of files) copyFileSync(file, join(stage, file));
  writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const npm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args],
    { cwd: stage, stdio: 'inherit' });
  npm('ci', '--omit=dev', '--ignore-scripts');
  const bundle = join(output, plugin.name + '.mcpb');
  npm('exec', '--yes', '--ignore-scripts', '--package=@anthropic-ai/mcpb@2.1.2', '--', 'mcpb', 'pack', '.', bundle);
  console.log(bundle);
}
