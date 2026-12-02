import assert from 'node:assert/strict';
import test from 'node:test';
import { loadWaniKaniMnemonic, loadWaniKaniPrimaryMeaning, loadWaniKaniReference, storedWaniKaniReference, storedWaniKaniUrl } from '../src/lib/server/content/wanikani-mnemonics.ts';

const glyph = '幅';
const url = `https://www.wanikani.com/kanji/${encodeURIComponent(glyph)}`;
const data = {
  characters: glyph, slug: glyph, hidden_at: null, level: 36,
  meanings: [{ meaning: 'Breadth', primary: false }, { meaning: 'Width', primary: true }],
  meaning_mnemonic: 'A <radical>synthetic component</radical>.\n  Second line.',
  meaning_hint: 'Synthetic meaning hint.', reading_mnemonic: 'Synthetic <reading>reading</reading>.', reading_hint: null,
};

function fixture(subjects = [{ object: 'kanji', data }], maxLevel = 60) {
  return async (input, init) => {
    assert.equal(input.origin, 'https://api.wanikani.com');
    assert.equal(init.headers.Authorization, 'Bearer synthetic');
    assert.equal(init.redirect, 'error');
    if (input.pathname === '/v2/user') return Response.json({ data: { subscription: { max_level_granted: maxLevel } } });
    assert.equal(input.pathname, '/v2/subjects');
    assert.equal(input.searchParams.get('slugs'), glyph);
    assert.equal(input.searchParams.get('types'), 'kanji');
    assert.equal(input.searchParams.get('hidden'), 'false');
    return Response.json({ data: subjects });
  };
}

test('WaniKani returns exact meaning and reading text for the enrolled kanji', async () => {
  assert.deepEqual(await loadWaniKaniMnemonic(glyph, 'synthetic', fixture()), {
    url, primaryMeaning: 'Width', meaning: data.meaning_mnemonic, meaningHint: data.meaning_hint, reading: data.reading_mnemonic, readingHint: '',
  });
  assert.deepEqual(await loadWaniKaniMnemonic(glyph, 'synthetic', fixture(undefined, 3)), { url });
});

test('the public kanji page supplies its one primary meaning even without a token', async () => {
  const html = `<title>WaniKani / Kanji / 幅</title><h1>WaniKani</h1>
    <h1 class="page-header__title"><span class="page-header__title-text">Width</span></h1>
    <h3>Alternative</h3><div>Breadth</div>`;
  assert.deepEqual(await loadWaniKaniPrimaryMeaning(glyph, async requestUrl => {
    assert.equal(requestUrl, url);
    return new Response(html);
  }), { url, primaryMeaning: 'Width' });
  assert.equal(await loadWaniKaniPrimaryMeaning('副', async () => new Response(html)), undefined);
  assert.equal(await loadWaniKaniPrimaryMeaning(glyph, async () => new Response(null, { status: 404 })), null);
  assert.equal(await loadWaniKaniPrimaryMeaning(glyph, async () => new Response(null, { status: 503 })), undefined);
});

test('verified primary meanings are usable without network or subscriber access', async () => {
  let requests = 0;
  const offline = async () => { requests++; throw new Error('Offline'); };
  assert.deepEqual(await loadWaniKaniReference(glyph, undefined, offline), { url, primaryMeaning: 'Width' });
  assert.deepEqual(await loadWaniKaniReference('帽', undefined, offline), {
    url: 'https://www.wanikani.com/kanji/%E5%B8%BD', primaryMeaning: 'Hat',
  });
  assert.equal(requests, 0);
  assert.deepEqual(await loadWaniKaniReference(glyph, 'synthetic', fixture(undefined, 3)), { url, primaryMeaning: 'Width' });
  assert.equal(await loadWaniKaniReference('大幅', undefined, async () => new Response(null, { status: 404 })), null);
});

test('WaniKani skips hidden, partial and non-kanji matches and leaves outages recoverable', async () => {
  const subjects = [
    { object: 'kanji', data: { ...data, characters: '大幅' } },
    { object: 'kanji', data: { ...data, hidden_at: '2026-01-01' } },
    { object: 'vocabulary', data },
  ];
  assert.equal(await loadWaniKaniMnemonic(glyph, 'synthetic', fixture(subjects)), null);
  assert.equal(await loadWaniKaniMnemonic(glyph, 'synthetic', async () => new Response(null, { status: 429 })), undefined);
  let requested = false;
  assert.equal(await loadWaniKaniMnemonic(glyph, '', async () => { requested = true; }), undefined);
  assert.equal(requested, false);
});

test('the stored source link must belong to the exact kanji and approved current evidence', () => {
  const reference = { status: 'approved', successor: null, payloadJson: { kind: 'generatedKanjiMnemonic', componentReferenceUrl: `https://www.wanikani.com/kanji/${glyph}` } };
  assert.equal(storedWaniKaniUrl(glyph, [reference]), url);
  assert.equal(storedWaniKaniUrl('副', [reference]), undefined);
  assert.equal(storedWaniKaniUrl(glyph, [{ ...reference, status: 'draft' }, { ...reference, successor: { id: 'new' } }]), undefined);
});

test('a complete stored WaniKani reference supplies the page text without the API', () => {
  const payload = {
    kind: 'dictionaryKanjiReference', addedBy: 'wanikani', primaryMeaning: 'Width',
    meaningMnemonic: 'Towel over scarecrow.', meaningHint: 'The scarecrow creeps you out.',
    readingMnemonic: 'The width of a habanero (はば) pepper.', readingHint: '',
    meaningMnemonicUrl: url,
  };
  const stored = { status: 'approved', successor: null, payloadJson: payload };
  assert.deepEqual(storedWaniKaniReference(glyph, [stored]), {
    url, primaryMeaning: 'Width', meaning: 'Towel over scarecrow.',
    meaningHint: 'The scarecrow creeps you out.', reading: 'The width of a habanero (はば) pepper.', readingHint: '',
  });
  // Another glyph, an incomplete payload, superseded evidence or a foreign URL cannot supply text.
  assert.equal(storedWaniKaniReference('副', [stored]), null);
  assert.equal(storedWaniKaniReference(glyph, [{ ...stored, payloadJson: { ...payload, primaryMeaning: '' } }]), null);
  assert.equal(storedWaniKaniReference(glyph, [{ ...stored, payloadJson: { ...payload, meaningMnemonic: '' } }]), null);
  assert.equal(storedWaniKaniReference(glyph, [{ ...stored, successor: { id: 'new' } }]), null);
  assert.equal(storedWaniKaniReference(glyph, [{ ...stored, payloadJson: { ...payload, meaningMnemonicUrl: 'https://example.com/kanji/%E5%B9%85' } }]), null);
  // A generated mnemonic is not a WaniKani page capture even when it links to one.
  assert.equal(storedWaniKaniReference(glyph, [{ ...stored, payloadJson: { ...payload, kind: 'generatedKanjiMnemonic' } }]), null);
});
