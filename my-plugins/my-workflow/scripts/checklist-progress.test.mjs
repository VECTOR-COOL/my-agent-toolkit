import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { analyze } from './checklist-progress.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'checklist-progress.mjs');

const GOOD = `# 計畫

## Checklist（唯一進度來源）

**第 1 批**

- [x] T1 甲 — 2026-01-01，\`abc1234\`
- [x] T2 乙（2026-01-02：檢查通過）
- [ ] T3 丙

**擱置（下一版）**

- [ ] 之後再做

## 完成定義

- [ ] 不算在進度裡

## 擱置（下一版）

### 細節

文字
`;

const temps = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function file(text) {
  const dir = mkdtempSync(join(tmpdir(), 'checklist-'));
  temps.push(dir);
  writeFileSync(join(dir, 'plan.md'), text);
  return join(dir, 'plan.md');
}

const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('只算 Checklist 一節，擱置另計', () => {
  assert.deepEqual(analyze(GOOD), { done: 2, total: 3, deferred: 1, noEvidence: [], misplaced: [] });
});

test('沒有 Checklist 章節就算整份', () => {
  const result = analyze('# x\r\n\r\n- [x] a — 2026-01-01 通過\r\n- [ ] b\r\n');
  assert.deepEqual([result.done, result.total], [1, 2]);
});

test('勾了但只有日期、沒有日期、只有括號日期都算沒寫證據', () => {
  const result = analyze('- [x] a\n- [x] b — 2026-01-01\n- [x] c（2026-01-01）。\n- [x] d\n  2026-01-01：指令通過\n- [ ] e\n');
  assert.deepEqual(result.noEvidence.map((x) => x.line), [1, 2, 3]);
});

test('擱置項後面還有一般項目會列出', () => {
  const result = analyze('## Checklist\n\n**擱置**\n\n- [ ] 後做\n\n**第 2 批**\n\n- [ ] 現在做\n');
  assert.deepEqual(result.misplaced, [{ line: 9, reason: '排在擱置項之後' }]);
});

test('擱置章節後面還有其他章節會列出', () => {
  const result = analyze('## 擱置\n\n- [ ] 後做\n\n## 其他\n');
  assert.deepEqual(result.misplaced, [{ line: 5, reason: '擱置章節之後還有其他章節' }]);
});

test('標題只是提到擱置、或在程式碼區塊內，不當成擱置', () => {
  const result = analyze('## 做法：擱置項移到最下方\n\n```\n## 擱置\n- [ ] 範例\n```\n\n- [ ] 一般\n\n## 其他\n');
  assert.deepEqual([result.total, result.deferred, result.misplaced.length], [1, 0, 0]);
});

test('預設只報告回 0，--strict 有問題回 1', () => {
  const bad = file('- [x] 沒證據\n');
  assert.equal(run(bad).status, 0);
  assert.match(run(bad).stdout, /完成 1／1/);
  assert.equal(run(bad, '--strict').status, 1);
  assert.equal(run(file(GOOD), '--strict').status, 0);
  assert.equal(run(file('沒有清單\n'), '--strict').status, 1);
});

test('參數錯誤回 2，讀不到檔回 1，--help 回 0', () => {
  assert.equal(run().status, 2);
  assert.equal(run('a', 'b').status, 2);
  assert.equal(run('--nope').status, 2);
  assert.equal(run(join(tmpdir(), 'no-such-checklist.md')).status, 1);
  assert.equal(run('--help').status, 0);
});
