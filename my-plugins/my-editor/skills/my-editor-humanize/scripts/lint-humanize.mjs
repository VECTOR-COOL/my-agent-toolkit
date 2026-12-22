#!/usr/bin/env node
// lint-humanize.mjs — 去 AI 口吻中「可由機器檢查」的部分。
// 檢查：字數、emoji 恰一個、禁用詞、小標／條列／粗體／hashtag 堆疊。
// 數不出來的：諧音錯字與標點亂飆；只列出該有幾個，交給人工看。
// 用法：node lint-humanize.mjs --platform fan|group|threads [--json] [檔案]（省略檔案則讀標準輸入）
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PLATFORMS = {
  fan: { label: '粉專', min: 250, max: 500 },
  group: { label: '社團', min: 200, max: 400 },
  threads: { label: 'Threads', min: 150, max: 300 },
};

// Ann 指定的禁用（2026-12-22）；「痛點解決方案」拆成兩詞，見 references/ann-rules.md
export const BANNED = [
  '在當今快速變化的時代', '隨著科技的發展', '值得注意的是', '不可否認的是',
  '總而言之', '綜上所述', '賦能', '助力', '打造', '深入探討', '痛點',
  '解決方案', '親愛的朋友們',
];

// 建議避開，只提醒
export const SUGGESTED = [
  '值得一提的是', '需要指出的是', '不難發現', '眾所周知', '讓我們一起',
  '在當今', '不得不說', '至關重要', '舉足輕重', '毋庸置疑', '不容忽視',
  '令人深思', '前所未有', '閉環', '抓手', '顆粒度', '降本增效', '底層邏輯',
];

const BANNED_PATTERNS = [
  { name: '首先…其次', re: /首先[\s\S]*其次/ },
  { name: '隨著…的發展／進步', re: /隨著.{0,10}的(發展|進步|普及)/ },
];

const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });

export function countChars(text) {
  return [...text.replace(/\s/g, '')].length;
}

export function countEmoji(text) {
  let n = 0;
  for (const { segment } of segmenter.segment(text)) {
    if (/\p{Extended_Pictographic}/u.test(segment)) n += 1;
  }
  return n;
}

export function expectedTypos(len, platform) {
  if (platform === 'threads') return [1, 2];
  if (len <= 200) return [1, 1];
  if (len <= 400) return [2, 2];
  return [2, 3];
}

export function expectedPunct(len) {
  const n = Math.max(1, Math.ceil(len / 200));
  return [n, n];
}

export function lint(text, { platform = 'fan' } = {}) {
  const spec = PLATFORMS[platform];
  if (!spec) throw new Error(`未知平台：${platform}（可用：${Object.keys(PLATFORMS).join('、')}）`);
  const errors = [];
  const warnings = [];
  const length = countChars(text);

  if (length < spec.min || length > spec.max) {
    warnings.push(`字數 ${length}，${spec.label} 建議 ${spec.min}–${spec.max}`);
  }

  const emoji = countEmoji(text);
  if (emoji !== 1) errors.push(`emoji 有 ${emoji} 個，必須恰好 1 個`);

  for (const word of BANNED) {
    if (text.includes(word)) errors.push(`禁用詞：${word}`);
  }
  for (const { name, re } of BANNED_PATTERNS) {
    if (re.test(text)) errors.push(`禁用句式：${name}`);
  }
  for (const word of SUGGESTED) {
    if (text.includes(word)) warnings.push(`建議避開：${word}`);
  }

  if (/^\s{0,3}#{1,6}\s/m.test(text)) errors.push('有 Markdown 小標');
  if (/^\s*([-*•]|\d+[.、)])\s+/m.test(text)) errors.push('有條列');
  if (/\*\*[^*\n]+\*\*/.test(text)) errors.push('有粗體');
  const hashtags = text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? [];
  if (hashtags.length >= 2) errors.push(`hashtag ${hashtags.length} 個，不要堆疊`);

  return {
    platform,
    length,
    emoji,
    errors,
    warnings,
    manual: {
      typos: expectedTypos(length, platform),
      punct: expectedPunct(length),
    },
  };
}

function format(r) {
  const range = ([a, b]) => (a === b ? `${a}` : `${a}–${b}`);
  const lines = [`平台 ${PLATFORMS[r.platform].label}，${r.length} 字，emoji ${r.emoji} 個`];
  for (const e of r.errors) lines.push(`✗ ${e}`);
  for (const w of r.warnings) lines.push(`! ${w}`);
  if (r.errors.length === 0) lines.push('✓ 機器可查的項目都通過');
  lines.push(`人工確認：諧音錯字應有 ${range(r.manual.typos)} 個（句尾、段尾、不重要處）；標點亂飆應有 ${range(r.manual.punct)} 處`);
  return lines.join('\n');
}

function main(argv) {
  const args = argv.slice(2);
  let platform = 'fan';
  let json = false;
  let file = null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--platform') platform = args[++i];
    else if (args[i] === '--json') json = true;
    else file = args[i];
  }
  const text = readFileSync(file ?? 0, 'utf8');
  const result = lint(text, { platform });
  console.log(json ? JSON.stringify(result, null, 2) : format(result));
  process.exitCode = result.errors.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
