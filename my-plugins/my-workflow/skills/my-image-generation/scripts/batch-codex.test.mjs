import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { EXIT, buildFinalPrompt, parseArgs, planBatch, runPlan, validateManifest } from './batch-codex.mjs';

const script = fileURLToPath(new URL('batch-codex.mjs', import.meta.url));
const tempDir = (n) => mkdtempSync(join(tmpdir(), `${n}-`));
const item = (name, extra = {}) => ({ name, prompt: `A picture of ${name}.`, ...extra });

test('parseArgs：需要 --manifest，--only 拆逗號', () => {
  assert.throws(() => parseArgs([]), /--manifest/);
  assert.throws(() => parseArgs(['--manifest', 'm.json', '--timeout', '-1']), /正數/);
  const o = parseArgs(['--manifest', 'm.json', '--only', 'a, b', '--dry-run', '--confirmed']);
  assert.deepEqual(o.only, ['a', 'b']);
  assert.equal(o.dryRun, true);
  assert.equal(o.confirmed, true);
});

test('validateManifest：抓出名稱、重複、比例、prompt 問題', () => {
  assert.deepEqual(validateManifest({ items: [item('a'), item('b', { ratio: '16:9' })] }), []);
  assert.match(validateManifest([]).join(), /JSON 物件/);
  assert.match(validateManifest({ items: [] }).join(), /非空/);
  const errs = validateManifest({
    style: 1,
    items: [item('Bad Name'), item('a'), item('a'), { name: 'c', prompt: ' ' }, item('d', { ratio: '5:1' }), item('e', { refs: 'x' })],
  }).join('\n');
  for (const re of [/style/, /小寫英數/, /重複/, /prompt 必填/, /ratio 不支援/, /refs/]) assert.match(errs, re);
});

test('buildFinalPrompt：接比例句與風格區塊，不重複比例', () => {
  assert.equal(
    buildFinalPrompt({ prompt: 'A cup\n on a sill.', ratio: '1:1' }, 'STYLE: watercolor.'),
    'A cup on a sill. Square 1:1 composition. STYLE: watercolor.',
  );
  assert.equal(buildFinalPrompt({ prompt: 'A cup. Wide 16:9 framing.', ratio: '16:9' }, ''), 'A cup. Wide 16:9 framing.');
  assert.equal(buildFinalPrompt({ prompt: 'A cup.' }, undefined), 'A cup.');
});

test('planBatch：續跑跳過已存在、--only 另存新版號、未選取跳過', () => {
  const m = { outDir: 'out', style: 'STYLE.', items: [item('a'), item('b', { section: '第二段', refs: ['r.png'] }), item('c')] };
  const base = resolve('base');
  const existing = new Set([join(base, 'out', 'a.png'), join(base, 'out', 'b.png')]);
  const has = (p) => existing.has(p);

  const resume = planBatch(m, base, null, has);
  assert.deepEqual(resume.map((p) => p.action), ['skip-exists', 'skip-exists', 'generate']);
  assert.equal(resume[2].out, join(base, 'out', 'c.png'));
  assert.equal(resume[1].refs[0], join(base, 'r.png'));
  assert.equal(resume[1].section, '第二段');
  assert.match(resume[2].prompt, /STYLE\.$/);

  const redo = planBatch(m, base, ['b'], has);
  assert.deepEqual(redo.map((p) => p.action), ['skip-not-selected', 'generate', 'skip-not-selected']);
  assert.equal(redo[1].out, join(base, 'out', 'b-v2.png'));

  assert.throws(() => planBatch(m, base, ['zzz'], has), /找不到項目/);
});

test('CLI：--dry-run 列出計畫不生成；超過 4 張沒 --confirmed 回結束碼 5', () => {
  const dir = tempDir('batch');
  const manifest = join(dir, 'article.json');
  writeFileSync(manifest, JSON.stringify({ style: 'STYLE: ink.', items: ['a', 'b', 'c', 'd', 'e'].map((n) => item(n, { ratio: '4:3' })) }));

  const dry = spawnSync(process.execPath, [script, '--manifest', manifest, '--dry-run'], { encoding: 'utf8' });
  assert.equal(dry.status, EXIT.OK, dry.stderr);
  const out = JSON.parse(dry.stdout);
  assert.equal(out.toGenerate, 5);
  assert.equal(out.plan[0].prompt, 'A picture of a. Landscape 4:3 composition. STYLE: ink.');
  assert.equal(out.plan[0].out, join(dir, 'generated-images', 'a.png'));

  const guard = spawnSync(process.execPath, [script, '--manifest', manifest], { encoding: 'utf8' });
  assert.equal(guard.status, EXIT.NEEDS_CONFIRM);
  assert.match(guard.stderr, /--confirmed/);
});

test('CLI：清單錯誤回結束碼 1', () => {
  const dir = tempDir('batch-bad');
  const manifest = join(dir, 'bad.json');
  writeFileSync(manifest, '{ not json');
  const r = spawnSync(process.execPath, [script, '--manifest', manifest], { encoding: 'utf8' });
  assert.equal(r.status, EXIT.USAGE);
  assert.match(r.stderr, /JSON/);
});

test('runPlan：累計失敗 3 次就終止並回報原因，其餘標 aborted', () => {
  const plan = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => ({ name, section: null, action: 'generate' }));
  const called = [];
  const { results, stopReason } = runPlan(plan, (p) => {
    called.push(p.name);
    if (p.name !== 'b') throw new Error(`額度用完 ${p.name}\n細節`);
    return { file: 'b.png' };
  });
  assert.deepEqual(called, ['a', 'b', 'c', 'd']);
  assert.deepEqual(results.map((r) => r.status), ['failed', 'ok', 'failed', 'failed', 'aborted', 'aborted']);
  assert.match(stopReason, /失敗 3 次，已終止生圖/);
  assert.match(stopReason, /d：額度用完 d/);
});

test('runPlan：嚴格串行，上一張結束才開始下一張', () => {
  const plan = ['a', 'b', 'c'].map((name) => ({ name, section: null, action: 'generate' }));
  const events = [];
  let active = 0;
  runPlan(plan, (p) => {
    active += 1;
    assert.equal(active, 1, '同一時間只能有一張在生成');
    events.push(`start:${p.name}`);
    events.push(`end:${p.name}`);
    active -= 1;
    return {};
  });
  assert.deepEqual(events, ['start:a', 'end:a', 'start:b', 'end:b', 'start:c', 'end:c']);
});

test('runPlan：失敗未達 3 次照常跑完，不帶終止原因', () => {
  const plan = ['a', 'b', 'c'].map((name) => ({ name, section: null, action: 'generate' }));
  const { results, stopReason } = runPlan(plan, (p) => {
    if (p.name !== 'c') throw new Error('x');
    return {};
  });
  assert.deepEqual(results.map((r) => r.status), ['failed', 'failed', 'ok']);
  assert.equal(stopReason, null);
});
