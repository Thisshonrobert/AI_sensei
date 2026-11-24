import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { kanjiConnection, connectionForItem } from '../src/lib/server/content/kanji-connections.mjs';

test('shows a learning connection only for the matching word and reading', () => {
  assert.match(kanjiConnection('刺激', 'しげき'), /senses/);
  assert.match(kanjiConnection('影響', 'えいきょう'), /rain/i);
  assert.equal(kanjiConnection('刺激', 'wrong'), null);
  assert.equal(kanjiConnection('未知', 'みち'), null);
});

test('selects only a current, bounded generated explanation for the exact item revision', () => {
  const item={revision:2,vocabulary:{writtenForm:'未知',reading:'みち'}};
  const entry={kind:'explanation',status:'draft',origin:'generated',successor:null,payloadJson:{kind:'generatedKanjiConnection',itemRevision:2,word:'未知',reading:'みち',explanation:'A learning connection.'}};
  assert.equal(connectionForItem(item,[entry]),'A learning connection.');
  assert.equal(connectionForItem({...item,revision:3},[entry]),null);
  assert.equal(connectionForItem(item,[{...entry,successor:{id:'new'}}]),null);
  assert.equal(connectionForItem(item,[entry,entry]),null);
});
