import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CLI_ARGS, EXIT, OUTPUT_DIR, UNAVAILABLE_MARKER, buildInstruction, checkGemini, generateImage, parseArgs,
} from './gemini-image.mjs';

const script = fileURLToPath(new URL('gemini-image.mjs', import.meta.url));
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000400000002008060000', 'hex');

function withDir(fn) {
  const d = mkdtempSync(join(tmpdir(), 'gemini-test-'));
  try { fn(d); } finally { rmSync(d, { recursive: true, force: true }); }
}

// 假的 gemini：把圖寫進工作目錄的 nanobanana-output/。
const fakeRun = (file, reply = 'done') => (args, { cwd }) => {
  if (file) {
    mkdirSync(join(cwd, OUTPUT_DIR));
    writeFileSync(join(cwd, OUTPUT_DIR, file.name), file.data);
  }
  return { status: 0, stdout: JSON.stringify({ response: reply }), stderr: '' };
};

test('parseArgs 驗證必要參數、副檔名、比例', () => {
  assert.equal(parseArgs(['--prompt', 'x', '--out', 'a.png', '--aspect', '16:9']).aspect, '16:9');
  assert.throws(() => parseArgs(['--out', 'a.png']), /--prompt/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.gif']), /副檔名/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.png', '--aspect', '7:3']), /--aspect/);
});

test('buildInstruction：生圖與改圖用不同工具', () => {
  assert.match(buildInstruction('a cat', { aspect: '1:1' }), /generate_image[\s\S]*Aspect ratio: 1:1[\s\S]*a cat/);
  assert.match(buildInstruction('a cat', { refPath: '/w/input/ref-1.png' }), /edit_image.*ref-1\.png/);
});

test('命令列只預先允許生圖與改圖，不用 yolo', () => {
  assert.ok(!CLI_ARGS.includes('--yolo') && !CLI_ARGS.includes('-y'));
  // gemini 的 --allowed-tools 一個旗標只吃一個值，寫在一起第二個會被當成提示詞而整個指令失敗。
  assert.deepEqual(CLI_ARGS.slice(0, 4), ['--allowed-tools', 'generate_image', '--allowed-tools', 'edit_image']);
});

test('checkGemini：依序檢查 CLI、擴充功能、API Key', () => {
  const ok = () => ({ status: 0, stdout: '0.27.3\n' });
  assert.match(checkGemini({}, () => ({ status: 1 })).reason, /找不到 gemini/);
  withDir((d) => {
    assert.match(checkGemini({ GEMINI_IMAGE_EXT_DIR: d }, ok).reason, /擴充功能/);
    writeFileSync(join(d, 'gemini-extension.json'), '{"version":"1.0.12"}');
    assert.match(checkGemini({ GEMINI_IMAGE_EXT_DIR: d }, ok).reason, /API Key/);
    const s = checkGemini({ GEMINI_IMAGE_EXT_DIR: d, NANOBANANA_API_KEY: 'k' }, ok);
    assert.equal(s.ok, true);
    assert.equal(s.extension, '1.0.12');
    assert.equal(s.paid, true);
    assert.ok(!JSON.stringify(s).includes('"k"'), '結果不可帶出 Key');
  });
});

test('generateImage：找到產出、依實際格式改副檔名、清掉暫存', () => {
  withDir((d) => {
    const env = { MY_IMAGE_GEN_TMPDIR: join(d, 'tmp') };
    const r = generateImage({ prompt: 'p', out: join(d, 'a.jpg'), env, run: fakeRun({ name: 'p.png', data: PNG }) });
    assert.equal(r.file, join(d, 'a.png'));
    assert.equal(r.extAdjusted, true);
    assert.deepEqual([r.width, r.height], [64, 32]);
    assert.ok(existsSync(r.file));
  });
});

test('generateImage：沒產圖回 3 並帶出原因；已存在回 1；多張參考圖回 3', () => {
  withDir((d) => {
    const env = { MY_IMAGE_GEN_TMPDIR: join(d, 'tmp') };
    assert.throws(
      () => generateImage({ prompt: 'p', out: join(d, 'a.png'), env, run: fakeRun(null, `${UNAVAILABLE_MARKER}: billing`) }),
      (e) => e.exitCode === EXIT.GENERATION_FAILED && /billing/.test(e.message),
    );
    writeFileSync(join(d, 'b.png'), PNG);
    assert.throws(() => generateImage({ prompt: 'p', out: join(d, 'b.png'), env }), (e) => e.exitCode === EXIT.USAGE);
    assert.throws(
      () => generateImage({ prompt: 'p', out: join(d, 'c.png'), refs: [join(d, 'b.png'), join(d, 'b.png')], env }),
      (e) => e.exitCode === EXIT.GENERATION_FAILED,
    );
  });
});

test('CLI：參數錯誤回 1，--help 回 0 並說明付費', () => {
  assert.equal(spawnSync(process.execPath, [script, '--nope'], { encoding: 'utf8' }).status, EXIT.USAGE);
  const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /付費/);
});
