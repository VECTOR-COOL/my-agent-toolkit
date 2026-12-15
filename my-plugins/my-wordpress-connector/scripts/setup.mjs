import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import spec from '../openapi.json' with { type: 'json' };

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const output = new URL('../dist/wordpress-setup.html', import.meta.url);
if (process.argv.includes('--help')) {
  console.log('npm run setup [-- --dry-run | --force]  產生可離線開啟的 WordPress 設定頁。');
} else {
  // Some importers expect name/in on each parameter and inline response objects.
  const resolveRef = entry => entry.$ref
    ? entry.$ref.split('/').slice(1).reduce((obj, key) => obj[key], spec)
    : entry;
  for (const { get } of Object.values(spec.paths)) {
    get.parameters = get.parameters.map(resolveRef);
    for (const code of Object.keys(get.responses)) get.responses[code] = resolveRef(get.responses[code]);
  }
  delete spec.components.parameters;
  delete spec.components.responses;

  // Inline the same validation functions used by the REST client. No file:// fetch required.
  const instructions = source('../skills/my-wordpress-connector/SKILL.md').split('## 唯讀操作')[1].trim();
  const html = source('./setup.template.html')
    .replace('/* instructions */', () => JSON.stringify(instructions).replaceAll('<', '\\u003c'))
    .replace('/* credentials */', () => source('../src/credentials.mjs').replace(/^export /gm, ''))
    .replace('/* openapi */', () => JSON.stringify(spec).replaceAll('<', '\\u003c'));
  if (!process.argv.includes('--dry-run')) {
    mkdirSync(new URL('.', output), { recursive: true });
    try {
      writeFileSync(output, html, { flag: process.argv.includes('--force') ? 'w' : 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      console.error('檔案已存在，請用 npm run setup -- --force 重新產生。');
      process.exitCode = 1;
    }
  }
  console.log(output.pathname);
}
