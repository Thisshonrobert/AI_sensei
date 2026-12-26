import test from 'node:test';
import assert from 'node:assert/strict';
import { spaceExample } from '../src/lib/server/content/grammar-spacing.mjs';

test('keeps inflections and particles attached and aligns the supplied kana', async () => {
  assert.deepEqual(await spaceExample('ここにいる限り、安全だ。','ここにいるかぎり、あんぜんだ。'), {
    japanese:'ここに いる 限り、 安全だ。', reading:'ここに いる かぎり、 あんぜんだ。'
  });
  assert.equal((await spaceExample('本日に限り、入場は無料です。')).japanese, '本日に限り、 入場は 無料です。');
});

test('preserves dialogue, non-dictionary readings and existing spaces', async () => {
  const japanese = '今日は休みです。\n明日は出かけます。';
  const reading = 'きょうはやすみです。\nあすはでかけます。';
  const result = await spaceExample(japanese, reading);
  for (const key of ['japanese','reading']) {
    assert.equal(result[key].replaceAll(' ',''), key === 'reading' ? reading : japanese);
    assert.ok(result[key].split('\n').every(line => line.includes(' ')));
  }
  assert.deepEqual(await spaceExample(result.japanese, result.reading),result);
});
