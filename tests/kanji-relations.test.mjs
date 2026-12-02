import assert from 'node:assert/strict';
import test from 'node:test';
import { kanjiReferenceVocabulary, visualLookalikes } from '../src/lib/server/content/kanji-relations.ts';

test('look-alikes are direct, reciprocal pairs without matches based only on a radical', () => {
  assert.deepEqual(visualLookalikes('普'), ['喜', '善']);
  assert(!visualLookalikes('普').includes('音'));
  assert(visualLookalikes('幅').includes('帽'));
  assert(visualLookalikes('帽').includes('幅'));
  assert(!visualLookalikes('幅').includes('帳'));
  assert(!visualLookalikes('帽').includes('福'));
  assert.deepEqual(visualLookalikes('𠀀'), []);
});

test('kanji vocabulary combines approved examples and dictionary words by exact form and reading', () => {
  const source = (word, reading, status = 'approved', successor = null) => ({
    kind: 'sentence', status, successor, payloadJson: { sourceWord: true, japanese: word, reading },
  });
  const references = [
    source('普及', 'ふきゅう'), source('普通', 'ふつう'),
    source('普段', 'incorrect', 'draft'), source('普遍的', 'incorrect', 'approved', {}),
    source('全く違う', 'まったくちがう'),
  ];
  const payloads = [{ combinations: [
    { term: '普通', reading: 'ふつう', meaning: 'ordinary' },
    { term: '普及', reading: 'ふきゅう', meaning: 'spread' },
    { term: '普遍', reading: 'ふへん', meaning: 'universality' },
  ] }];
  const vocabulary = [{ writtenForm: 'ふつう', alternativeFormsJson: ['普通'], reading: 'ふつう' }];
  const result = kanjiReferenceVocabulary('普', references, payloads, vocabulary);

  assert.deepEqual(result.filter(row => !row.dictionary), [
    { word: '普及', reading: 'ふきゅう', meaning: 'spread' },
    { word: '普遍', reading: 'ふへん', meaning: 'universality' },
  ]);
  assert(result.some(row => row.dictionary && row.word === '普遍的' && row.reading === 'ふへんてき'));
  assert(result.every(row => row.word.includes('普') && row.word !== '普通' && row.reading !== 'incorrect'));
  assert.equal(new Set(result.map(row => JSON.stringify([row.word, row.reading]))).size, result.length);
});
