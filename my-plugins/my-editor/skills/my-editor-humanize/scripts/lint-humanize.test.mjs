import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lint, countChars, countEmoji, expectedTypos, expectedPunct, BANNED,
} from './lint-humanize.mjs';

// 約 170 字、一個 emoji、無禁用詞的 Threads 稿
const CLEAN = [
  '續約通知跳出來，我都會停三秒。',
  '不是付不起。就是覺得怪。開個檔案，改幾個字，匯出而已，每個月先繳錢。',
  '停了，檔案還在，工具沒了。',
  '很多公司就是這樣被綁住的。綁一個員工，綁一個平台，綁一個只有老闆知道密碼的帳號。',
  '誰離職了也不知道，誰還登得進去更不知道。逗號救不了這個。',
  '有時候出事，真的不是對方多厲害。是門一直沒關好，我們還以為鎖了。',
  '你算一下自己每個月被扣幾個訂閱，哪個停掉明天就不能工作 🙂',
].join('\n');

test('countChars 不計空白與換行', () => {
  assert.equal(countChars('你 好\n嗎'), 3);
});

test('countEmoji 數得出個數，一組 ZWJ 序列算一個', () => {
  assert.equal(countEmoji('沒有'), 0);
  assert.equal(countEmoji('一個 🙂'), 1);
  assert.equal(countEmoji('兩個 🙂😶'), 2);
  assert.equal(countEmoji('家 👨‍👩‍👧'), 1);
});

test('乾淨稿通過：無 error，Threads 字數在範圍內', () => {
  const r = lint(CLEAN, { platform: 'threads' });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.emoji, 1);
});

test('Ann 指定的禁用詞每一個都擋得到', () => {
  for (const word of BANNED) {
    const r = lint(`${CLEAN}\n${word}`, { platform: 'threads' });
    assert.ok(r.errors.some((e) => e.includes(word)), `沒擋到 ${word}`);
  }
});

test('首先…其次 擋，單獨的「最後」不擋', () => {
  assert.ok(lint(`${CLEAN}\n首先看帳單，其次看合約`).errors.some((e) => e.includes('首先')));
  assert.deepEqual(lint(`${CLEAN}\n最後只剩寫文案`, { platform: 'threads' }).errors, []);
});

test('隨著…的發展 句式擋', () => {
  assert.ok(lint(`${CLEAN}\n隨著 AI 的發展`).errors.some((e) => e.includes('隨著')));
});

test('emoji 不是恰好一個就是 error', () => {
  assert.ok(lint(CLEAN.replace(' 🙂', ''), { platform: 'threads' }).errors.some((e) => e.includes('emoji')));
  assert.ok(lint(`${CLEAN} 😶`, { platform: 'threads' }).errors.some((e) => e.includes('emoji')));
});

test('小標、條列、粗體、hashtag 堆疊都擋；單一 hashtag 不擋', () => {
  const has = (extra, key) => lint(`${CLEAN}\n${extra}`).errors.some((e) => e.includes(key));
  assert.ok(has('## 小標', '小標'));
  assert.ok(has('- 第一點', '條列'));
  assert.ok(has('1. 第一點', '條列'));
  assert.ok(has('這是**重點**', '粗體'));
  assert.ok(has('#行銷 #AI', 'hashtag'));
  assert.ok(!has('#行銷', 'hashtag'));
});

test('字數超出平台範圍只警告，不算 error', () => {
  const r = lint(`${CLEAN}\n${'字'.repeat(400)}`, { platform: 'threads' });
  assert.ok(r.warnings.some((w) => w.includes('字數')));
  assert.ok(!r.errors.some((e) => e.includes('字數')));
});

test('建議避開的詞只警告', () => {
  const r = lint(`${CLEAN}\n眾所周知`, { platform: 'threads' });
  assert.ok(r.warnings.some((w) => w.includes('眾所周知')));
  assert.deepEqual(r.errors, []);
});

test('錯字個數依字數與平台', () => {
  assert.deepEqual(expectedTypos(150, 'fan'), [1, 1]);
  assert.deepEqual(expectedTypos(300, 'fan'), [2, 2]);
  assert.deepEqual(expectedTypos(450, 'fan'), [2, 3]);
  assert.deepEqual(expectedTypos(280, 'threads'), [1, 2]);
});

test('標點亂飆次數每滿 200 字加一', () => {
  assert.deepEqual(expectedPunct(100), [1, 1]);
  assert.deepEqual(expectedPunct(300), [2, 2]);
  assert.deepEqual(expectedPunct(450), [3, 3]);
});

test('未知平台丟錯', () => {
  assert.throws(() => lint(CLEAN, { platform: 'x' }), /未知平台/);
});
