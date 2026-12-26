import test from 'node:test';
import assert from 'node:assert/strict';
import { grammarRanges } from '../src/lib/grammar-highlight.mjs';

const marked = (pattern, sentence) => grammarRanges(pattern, sentence).map(([a,b])=>sentence.slice(a,b));

test('preserves spacing and distinguishes the intended pattern', () => {
  assert.deepEqual(marked('～限り②','ここに いる 限り、 安全だ。'), ['限り']);
  assert.deepEqual(marked('～に限り','本日に 限り、 無料です。'), ['に 限り']);
  assert.deepEqual(marked('～げ','とても 静かだ。'), []);
  assert.deepEqual(marked('～かけ','読みかけの 本と 書きかけの 手紙'), ['かけ','かけ']);
});

test('marks both parts without highlighting the intervening words', () => {
  assert.deepEqual(marked('～さえ～ば','水さえ あれば、 大丈夫。'), ['さえ','ば']);
  assert.deepEqual(marked('～に限って～ない','彼に限って、 うそは つかない。'), ['に限って','ない']);
  assert.deepEqual(marked('〜ざるを得ない','帰らざるを 得なくなった。'), ['ざるを 得なくなった']);
});
