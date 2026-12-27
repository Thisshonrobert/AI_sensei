import test from 'node:test';
import assert from 'node:assert/strict';
import { examRecords, loadExamQuestions } from '../scripts/load-exam-questions.mjs';
import { completed, generatedPractice, optionNotes } from '../src/lib/exam.ts';

test('generated practice requires one blank, four distinct choices and complete explanations', () => {
  const options = ['あ','い','う','え'];
  const p = {kind:'generatedGrammarPractice', examId:'practice', question:'前（ ）後', options,
    answer:3, notes:options.map(meaning=>({meaning,reason:'reason'}))};
  assert.deepEqual(completed(generatedPractice(p)), {before:'前',filled:'う',after:'後'});
  for (const change of [{kind:'pastExamQuestion'},{question:'前後'},{answer:5},{answer:0},
    {notes:p.notes.slice(1)},{options:['あ','い','う','う']},{question:'（ ）（ ）'}]) {
    assert.equal(generatedPractice({...p,...change}),undefined);
  }
});

test('exam explanations require a complete matching draft and answer key', () => {
  const [a] = examRecords(rows);
  const notes = a.payload.options.map(meaning => ({meaning,reason:'example'}));
  const payload = {examId:'a',revision:1,answer:2,notes};
  assert.deepEqual(optionNotes(a.payload,1,payload),notes);
  for (const change of [{revision:2},{answer:1},{examId:'b'},{notes:notes.slice(1)},{notes:[null,...notes.slice(1)]}]) {
    assert.equal(optionNotes(a.payload,1,{...payload,...change}),undefined);
  }
});

const base = { sitting: '2099-07', options: ['あ', 'い', 'う', 'え'], tests: [], wrongOptionPoints: [] };
const rows = [
  { id: 'p', sitting: '2099-07', passage: '文（50）。' },
  { ...base, id: 'a', number: 33, section: 7, question: '前（ ）後', answer: 2, tests: ['A'], wrongOptionPoints: ['A', 'B'] },
  { ...base, id: 'b', number: 45, section: 8, question: '前＿＿ ★ ＿＿ ＿＿後', answer: 1, order: [2, 1, 4, 3] },
  { ...base, id: 'c', number: 50, section: 9, question: null, passageId: 'p', answer: 4 },
];

test('exam records keep tested and wrong-option links apart and fill the answer', () => {
  const [a, b, c] = examRecords(rows);
  assert.deepEqual(a.links, [{ pattern: 'A', role: 'target' }, { pattern: 'B', role: 'mention' }]);
  assert.equal(c.payload.passage, '文（50）。');
  assert.deepEqual(completed(a.payload), { before: '前', filled: 'い', after: '後' });
  assert.deepEqual(completed(b.payload), { before: '前', filled: 'いあえう', after: '後' });
  assert.equal(completed(c.payload), null);
  assert.throws(() => examRecords([{ ...rows[1], answer: 5 }]));
});

test('loading is draft-only, skips unchanged questions and supersedes changed ones', async () => {
  const stored = [];
  const db = {
    grammar: { findMany: async () => [{ itemId: '1', pattern: 'A' }, { itemId: '2', pattern: 'B' }] },
    content: {
      findMany: async () => stored.filter(c => !stored.some(n => n.supersedesId === c.id)),
      create: async ({ data }) => { stored.push({ ...data, id: String(stored.length), items: data.items.create }); },
    },
    $transaction: async work => work(db),
  };
  assert.equal((await loadExamQuestions(db, rows)).created, 1);
  assert.equal(stored.length, 0, 'dry run writes nothing');
  await loadExamQuestions(db, rows, { apply: true });
  assert.equal(stored[0].status, 'draft');
  assert.equal(stored[0].payloadJson.answerVerified, undefined);
  assert.equal((await loadExamQuestions(db, rows, { apply: true })).unchanged, 1);
  const changed = rows.map(r => r.id === 'a' ? { ...r, tests: ['B'] } : r);
  assert.equal((await loadExamQuestions(db, changed, { apply: true })).revised, 1);
  assert.equal(stored[1].revision, 2);
  assert.equal(stored[1].supersedesId, stored[0].id);
});
