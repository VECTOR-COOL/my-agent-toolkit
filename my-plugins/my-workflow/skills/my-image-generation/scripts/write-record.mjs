#!/usr/bin/env node
// 在圖檔旁寫一份同名 .prompt.md：日期、途徑、模型、格式尺寸、需求摘要、最終 prompt、修改紀錄。
// 之後要重生或微調時，讀這份就知道當初怎麼生的。預設不覆寫；--append 只在既有紀錄後追加修改紀錄。
// 結束碼：0 成功、1 參數錯誤或檔案已存在。

import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectImageType, imageSize } from './image-utils.mjs';

export const ROUTES = ['codex-cli', 'agy-cli', 'gemini-cli', 'chatgpt-web', 'gemini-web', 'ai-studio'];

const HELP = `用法：
  node write-record.mjs --image <圖檔> --prompt-file <prompt 檔> --route <途徑> [選項]
  node write-record.mjs --image <圖檔> --append --note "<這次改了什麼>"

必要（新建時）：
  --image <路徑>        已生成的圖檔
  --prompt-file <路徑>  最終使用的 prompt
  --route <途徑>        ${ROUTES.join('、')}

選項：
  --brief-file <路徑>   需求摘要（Markdown）
  --model <名稱>        途徑顯示的模型名稱；不知道就不要填
  --note <文字>         備註；搭配 --append 時是修改紀錄內容
  --append              紀錄已存在時，只追加一筆修改紀錄
  --date <YYYY-MM-DD>   紀錄日期，預設今天
  -h, --help            顯示說明

輸出：<圖檔去掉副檔名>.prompt.md`;

export function parseArgs(argv) {
  const opts = { append: false };
  const val = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${flag} 需要一個值`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h': case '--help': opts.help = true; break;
      case '--append': opts.append = true; break;
      case '--image': opts.image = val(a, i); i++; break;
      case '--prompt-file': opts.promptFile = val(a, i); i++; break;
      case '--brief-file': opts.briefFile = val(a, i); i++; break;
      case '--route': opts.route = val(a, i); i++; break;
      case '--model': opts.model = val(a, i); i++; break;
      case '--note': opts.note = val(a, i); i++; break;
      case '--date': opts.date = val(a, i); i++; break;
      default: throw new Error(`不認得的參數：${a}`);
    }
  }
  if (opts.help) return opts;
  if (!opts.image) throw new Error('需要 --image');
  if (opts.date && !/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) throw new Error('--date 格式須為 YYYY-MM-DD');
  if (opts.append) {
    if (!opts.note) throw new Error('--append 需要 --note 說明這次改了什麼');
    return opts;
  }
  if (!opts.promptFile) throw new Error('需要 --prompt-file');
  if (!opts.route) throw new Error('需要 --route');
  if (!ROUTES.includes(opts.route)) throw new Error(`--route 只能是：${ROUTES.join('、')}`);
  return opts;
}

export function recordPathFor(imagePath) {
  return join(dirname(imagePath), `${basename(imagePath, extname(imagePath))}.prompt.md`);
}

export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function renderRecord({ imageName, date, route, model, format, width, height, bytes, brief, prompt, note }) {
  const size = width && height ? `${width}×${height}` : '（讀不出來）';
  return [
    `# ${imageName}`,
    '',
    `- 日期：${date}`,
    `- 途徑：${route}`,
    `- 模型：${model || '（未記錄）'}`,
    `- 圖檔：${imageName}（${format}，${size}，${bytes} bytes）`,
    '',
    '## 需求摘要',
    '',
    brief?.trim() || '（未提供）',
    '',
    '## Prompt',
    '',
    '```text',
    prompt.trim(),
    '```',
    '',
    '## 修改紀錄',
    '',
    `- ${date}：初版${note ? `。${note}` : ''}`,
    '',
  ].join('\n');
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    console.error(`錯誤：${e.message}\n\n${HELP}`);
    process.exit(1);
  }
  if (opts.help) { console.log(HELP); return; }

  const image = resolve(opts.image);
  if (!existsSync(image)) { console.error(`錯誤：找不到圖檔：${image}`); process.exit(1); }
  const record = recordPathFor(image);
  const date = opts.date || today();

  if (opts.append) {
    if (!existsSync(record)) { console.error(`錯誤：還沒有紀錄檔：${record}，請先不加 --append 建立`); process.exit(1); }
    appendFileSync(record, `- ${date}：${opts.note}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, record, appended: opts.note }, null, 2));
    return;
  }

  if (existsSync(record)) {
    console.error(`錯誤：紀錄檔已存在：${record}（要追加修改紀錄請用 --append --note）`);
    process.exit(1);
  }
  for (const [flag, p] of [['--prompt-file', opts.promptFile], ['--brief-file', opts.briefFile]]) {
    if (p && !existsSync(p)) { console.error(`錯誤：找不到 ${flag}：${p}`); process.exit(1); }
  }
  const prompt = readFileSync(opts.promptFile, 'utf8');
  if (!prompt.trim()) { console.error('錯誤：prompt 是空的'); process.exit(1); }

  const buf = readFileSync(image);
  const format = detectImageType(buf);
  if (!format) { console.error(`錯誤：${image} 不是有效圖檔`); process.exit(1); }
  const size = imageSize(buf);

  const text = renderRecord({
    imageName: basename(image),
    date,
    route: opts.route,
    model: opts.model,
    format,
    width: size?.width,
    height: size?.height,
    bytes: buf.length,
    brief: opts.briefFile ? readFileSync(opts.briefFile, 'utf8') : '',
    prompt,
    note: opts.note,
  });
  writeFileSync(record, text, { encoding: 'utf8', flag: 'wx' });
  console.log(JSON.stringify({ ok: true, record }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
