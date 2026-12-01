import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { FILLED } from './test-fixtures.mjs';
import { assemblePrompt, briefFromSpec, loadSpec, parseSpec, validateSpec } from './build-prompt.mjs';

const script = fileURLToPath(new URL('build-prompt.mjs', import.meta.url));
const example = fileURLToPath(new URL('../templates/image-spec.example.md', import.meta.url));


test('parseSpec 讀出標題、設定、推理與欄位，忽略註解', () => {
  const s = parseSpec(FILLED);
  assert.equal(s.title, '咖啡濾杯產品情境照');
  assert.deepEqual(s.settings, { out: '2026-12-01-coffee-dripper.png', kind: 'photo', aspect: '16:9', engine: 'auto' });
  assert.deepEqual(s.refs, []);
  assert.match(s.reasoning, /驗收清單/);
  assert.doesNotMatch(s.reasoning, /註解/);
  assert.equal(s.fields.medium, 'A photorealistic product photo');
  assert.equal(s.fields.text, 'none');
  assert.deepEqual(validateSpec(s), []);
});

test('assemblePrompt 依固定順序組成完整句子', () => {
  const p = assemblePrompt(parseSpec(FILLED).fields);
  assert.equal(p, [
    'A photorealistic product photo of a matte white ceramic pour-over coffee dripper, coffee dripping into a clear glass server, on a light oak counter in a minimal Scandinavian kitchen.',
    'The dripper sits on the left third, leaving empty space on the right.',
    'Soft morning window light from the left.',
    'Cream, oak and coffee brown with a sage accent (#8FA58C).',
    'The mood is calm and slow.',
    'No text or lettering in the image.',
    'Avoid watermark, logos.',
  ].join(' '));
});

test('assemblePrompt 有文字時要求逐字照寫', () => {
  const p = assemblePrompt({ medium: 'A flat poster', subject: 'of a cup', setting: 'on cream paper', text: '"OPEN" in bold at the top' });
  assert.match(p, /Text in the image, spelled exactly as quoted: "OPEN" in bold at the top\./);
});

test('範本檔本身不能直接送出：列出所有未填項', () => {
  const s = parseSpec(readFileSync(example, 'utf8'));
  const errors = validateSpec(s);
  assert.ok(errors.some((e) => e.includes('標題')));
  assert.ok(errors.some((e) => e.includes('設定 out')));
  assert.ok(errors.some((e) => e.includes('推理補上的細節')));
  assert.ok(errors.some((e) => e.includes('medium')));
});

test('validateSpec 抓缺欄位、空的推理項、不認得的欄位', () => {
  const broken = FILLED
    .replace('- aspect: 16:9\n', '')
    .replace('- 第一眼要看到什麼：白色濾杯。', '- 第一眼要看到什麼：')
    .replace('### lighting', '### lightning');
  const errors = validateSpec(parseSpec(broken));
  assert.ok(errors.includes('設定缺少 aspect'));
  assert.ok(errors.some((e) => e.includes('第一眼要看到什麼')));
  assert.ok(errors.some((e) => e.includes('lightning')));
  assert.ok(errors.includes('Prompt 欄位缺少必填的 lighting'));
});

test('ref 可寫多行，none 會略過', () => {
  const s = parseSpec(FILLED.replace('- ref: none', '- ref: a.png\n- ref: b.jpg'));
  assert.deepEqual(s.refs, ['a.png', 'b.jpg']);
});

test('loadSpec 與 briefFromSpec', () => {
  const d = mkdtempSync(join(tmpdir(), 'spec-test-'));
  try {
    const f = join(d, 'x.spec.md');
    writeFileSync(f, FILLED);
    const spec = loadSpec(f);
    assert.match(spec.prompt, /^A photorealistic/);
    const brief = briefFromSpec(spec);
    assert.match(brief, /主題：咖啡濾杯產品情境照/);
    assert.match(brief, /類型：photo｜比例：16:9｜途徑：auto/);
    assert.throws(() => loadSpec(join(d, 'missing.md')), /找不到/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('CLI：範本回 1 並列出問題，填好的回 0 並印出 prompt', () => {
  const bad = spawnSync(process.execPath, [script, '--spec', example], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /規格檔不完整/);
  const d = mkdtempSync(join(tmpdir(), 'spec-cli-'));
  try {
    const f = join(d, 'x.spec.md');
    writeFileSync(f, FILLED);
    const ok = spawnSync(process.execPath, [script, '--spec', f, '--json'], { encoding: 'utf8' });
    assert.equal(ok.status, 0);
    assert.equal(JSON.parse(ok.stdout).settings.kind, 'photo');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
