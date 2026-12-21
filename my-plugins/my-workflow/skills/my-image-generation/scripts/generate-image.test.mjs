import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FILLED } from './test-fixtures.mjs';
import {
  EXIT, KIND_ORDER, engineOrder, expandSpecArgs, parseArgs, promptForCodex, runWithFallback, saveSpecArtifacts, specToArgv,
} from './generate-image.mjs';

const script = fileURLToPath(new URL('generate-image.mjs', import.meta.url));

test('engineOrder 依類型排序，指定途徑時另一個當備援', () => {
  assert.deepEqual(engineOrder({ kind: 'text' }), ['codex', 'agy']);
  assert.deepEqual(engineOrder({ kind: 'photo' }), ['agy', 'codex']);
  assert.deepEqual(engineOrder({ kind: 'edit' }), ['agy', 'codex']);
  assert.deepEqual(engineOrder({ kind: 'photo', engine: 'codex' }), ['codex', 'agy']);
  assert.deepEqual(engineOrder({ kind: 'text', fallback: false }), ['codex']);
  for (const order of Object.values(KIND_ORDER)) assert.equal(new Set(order).size, 2);
});

test('engineOrder：付費的 gemini 只有指定才用，不當別人的備援', () => {
  for (const order of Object.values(KIND_ORDER)) assert.ok(!order.includes('gemini'));
  assert.ok(!engineOrder({ kind: 'photo', engine: 'agy' }).includes('gemini'));
  assert.deepEqual(engineOrder({ kind: 'photo', engine: 'gemini' }), ['gemini', 'codex', 'agy']);
  assert.deepEqual(engineOrder({ engine: 'gemini', fallback: false }), ['gemini']);
  assert.equal(parseArgs(['--prompt', 'x', '--out', 'a.png', '--engine', 'gemini']).engine, 'gemini');
});

test('parseArgs 驗證 kind、engine、aspect', () => {
  const o = parseArgs(['--prompt', 'x', '--out', 'a.png', '--kind', 'photo', '--engine', 'agy', '--aspect', '16:9', '--no-fallback']);
  assert.equal(o.kind, 'photo');
  assert.equal(o.engine, 'agy');
  assert.equal(o.fallback, false);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.png', '--kind', 'meme']), /--kind/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.png', '--engine', 'dalle']), /--engine/);
  assert.throws(() => parseArgs(['--prompt', 'x', '--out', 'a.png', '--aspect', '7:3']), /--aspect/);
  assert.throws(() => parseArgs(['--out', 'a.png']), /--prompt/);
});

test('promptForCodex 把比例寫進 prompt', () => {
  assert.equal(promptForCodex(' a cat ', undefined), 'a cat');
  assert.match(promptForCodex('a cat', '16:9'), /a cat\n\nWide 16:9 composition\./);
});

function fake({ ok = true, reason = 'down', result, error }) {
  const calls = [];
  return {
    calls,
    check: () => (ok ? { ok: true, bin: 'x' } : { ok: false, reason }),
    generate: (o) => {
      calls.push(o);
      if (error) throw error;
      return result;
    },
  };
}

test('runWithFallback：第一個成功就不試第二個', () => {
  const codex = fake({ result: { file: 'a.png' } });
  const agy = fake({ result: { file: 'b.jpg' } });
  const r = runWithFallback(['codex', 'agy'], { prompt: 'p' }, { codex, agy });
  assert.equal(r.engine, 'codex');
  assert.equal(agy.calls.length, 0);
});

test('runWithFallback：第一個不可用或生成失敗就換另一個', () => {
  let r = runWithFallback(['codex', 'agy'], {}, { codex: fake({ ok: false }), agy: fake({ result: { file: 'b.jpg' } }) });
  assert.equal(r.engine, 'agy');
  assert.equal(r.attempts[0].stage, 'check');

  const err = Object.assign(new Error('boom'), { exitCode: 3 });
  r = runWithFallback(['agy', 'codex'], {}, { agy: fake({ error: err }), codex: fake({ result: { file: 'a.png' } }) });
  assert.equal(r.engine, 'codex');
  assert.equal(r.attempts[0].stage, 'generate');
});

test('runWithFallback：參數錯誤不換途徑', () => {
  const usage = Object.assign(new Error('exists'), { exitCode: 1 });
  const codex = fake({ result: {} });
  assert.throws(() => runWithFallback(['agy', 'codex'], {}, { agy: fake({ error: usage }), codex }), /exists/);
  assert.equal(codex.calls.length, 0);
});

test('runWithFallback：全部不可用回 2，有生成失敗回 3', () => {
  try {
    runWithFallback(['codex', 'agy'], {}, { codex: fake({ ok: false }), agy: fake({ ok: false }) });
    assert.fail('應該丟錯');
  } catch (e) {
    assert.equal(e.exitCode, EXIT.ALL_UNAVAILABLE);
  }
  const err = Object.assign(new Error('boom'), { exitCode: 3 });
  try {
    runWithFallback(['codex', 'agy'], {}, { codex: fake({ error: err }), agy: fake({ ok: false }) });
    assert.fail('應該丟錯');
  } catch (e) {
    assert.equal(e.exitCode, EXIT.ALL_FAILED);
    assert.equal(e.attempts.length, 2);
  }
});

test('specToArgv：只給檔名保留原樣、相對路徑以規格檔資料夾為準、ref 轉絕對路徑', () => {
  const spec = { prompt: 'P', refs: ['refs/a.png'], settings: { out: 'a.png', kind: 'photo', aspect: '16:9', engine: 'agy' } };
  const argv = specToArgv(spec, join('/base'));
  assert.deepEqual(argv.slice(0, 8), ['--prompt', 'P', '--out', 'a.png', '--kind', 'photo', '--aspect', '16:9']);
  assert.deepEqual(argv.slice(8, 10), ['--engine', 'agy']);
  assert.equal(argv[10], '--ref');
  assert.ok(argv[11].endsWith(join('base', 'refs', 'a.png')));
  const sub = specToArgv({ ...spec, refs: [], settings: { ...spec.settings, out: 'img/a.png', engine: 'auto' } }, join('/base'));
  assert.ok(sub[3].endsWith(join('base', 'img', 'a.png')));
  assert.ok(!sub.includes('--engine'));
});

test('expandSpecArgs：規格展開在前，命令列參數可覆蓋', () => {
  const d = mkdtempSync(join(tmpdir(), 'gen-spec-'));
  try {
    const f = join(d, 'x.spec.md');
    writeFileSync(f, FILLED);
    const { argv, spec } = expandSpecArgs(['--spec', f, '--kind', 'edit']);
    const o = parseArgs(argv);
    assert.equal(o.kind, 'edit');
    assert.equal(o.aspect, '16:9');
    assert.equal(o.out, '2026-12-01-coffee-dripper.png');
    assert.equal(o.prompt, spec.prompt);
    assert.deepEqual(expandSpecArgs(['--prompt', 'x']).spec, null);
    assert.throws(() => expandSpecArgs(['--spec']), /需要一個值/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('saveSpecArtifacts：寫 .prompt.md 紀錄並複製 .spec.md，已存在不覆寫', () => {
  const d = mkdtempSync(join(tmpdir(), 'gen-save-'));
  try {
    const specPath = join(d, 'in.spec.md');
    writeFileSync(specPath, FILLED);
    const img = join(d, 'out.jpg');
    writeFileSync(img, 'x');
    const spec = expandSpecArgs(['--spec', specPath]).spec;
    const result = { file: img, format: 'jpeg', width: 10, height: 10, bytes: 1 };
    const saved = saveSpecArtifacts({ spec, specPath, result, engine: 'agy' });
    assert.equal(saved.record, join(d, 'out.prompt.md'));
    assert.equal(saved.spec, join(d, 'out.spec.md'));
    const record = readFileSync(saved.record, 'utf8');
    assert.match(record, /途徑：agy-cli/);
    assert.match(record, /理解與推理/);
    assert.match(record, /A photorealistic product photo/);
    assert.ok(existsSync(saved.spec));
    assert.deepEqual(saveSpecArtifacts({ spec, specPath, result, engine: 'agy' }), {});
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('CLI：參數錯誤回 1，--help 回 0', () => {
  assert.equal(spawnSync(process.execPath, [script, '--kind', 'x'], { encoding: 'utf8' }).status, EXIT.USAGE);
  const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--kind/);
});
