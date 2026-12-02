// Approved English glosses are stored as field supplements so the canonical book
// wording in Item fields stays untouched. Resolution is presentation only.
// A printed English book meaning is authoritative; a supplement fills only a
// missing meaning or replaces Japanese-only book wording with an English gloss.
export const KANJI_MEANING_FIELD_PATHS = ['meaning_en', 'meanings_en', 'meaning', 'meanings'];

const strings = value => Array.isArray(value)
  ? value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim())
  : typeof value === 'string' && value.trim() ? [value.trim()] : [];
// Import placeholders such as "Meaning not supplied by source" are not printed meanings.
const placeholder = value => /^(?:meaning )?not supplied\b/i.test(value) || /^not_supplied$/i.test(value);
const hasEnglishText = value => /[A-Za-z]/.test(value) && !placeholder(value);
// Choice-mode recall needs an optionable English gloss: each meaning must be printable ASCII
// with Latin letters (the same rule the choice builder applies with isEnglishMeaning).
export const isEnglishGloss = value => { const text = String(value ?? '').trim(); return /^[\x20-\x7E]+$/.test(text) && /[A-Za-z]/.test(text); };
const fieldRank = path => {
  const rank = KANJI_MEANING_FIELD_PATHS.indexOf(path);
  return rank === -1 ? KANJI_MEANING_FIELD_PATHS.length : rank;
};
// A verified WaniKani primary meaning is the single study gloss; then dictionary-backed
// glosses; then user wording; generated wording last. Newer revisions win within a tier.
const provenanceRank = content => content.payloadJson?.addedBy === 'wanikani' ? 0
  : content.origin === 'user' && content.payloadJson?.addedBy === 'dictionary' ? 1
  : content.origin === 'user' ? 2 : 3;
const time = value => value instanceof Date ? value.getTime() : Date.parse(value ?? '') || 0;
const compare = (a, b) => provenanceRank(a) - provenanceRank(b)
  || fieldRank(a.payloadJson.fieldPath) - fieldRank(b.payloadJson.fieldPath)
  || (b.revision ?? 0) - (a.revision ?? 0)
  || time(b.createdAt) - time(a.createdAt)
  || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);

export function isKanjiMeaningSupplement(content) {
  const payload = content?.payloadJson;
  if (!content || content.kind !== 'explanation' || content.status !== 'approved' || content.successor) return false;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  return payload.kind === 'dictionaryFieldSupplement'
    && fieldRank(payload.fieldPath) < KANJI_MEANING_FIELD_PATHS.length
    && strings(payload.selectedMeanings).length > 0;
}

// A supplement that carries the example word it describes belongs to that example,
// not to the kanji's own meaning. Example-word glosses are linked to kanji items too.
const describesExampleWord = content => {
  const value = content?.payloadJson?.originalJapanese;
  return typeof value === 'string' && value.trim().length > 0;
};

// Vocabulary and kanji share the same field-supplement rule; the name predates vocabulary use.
export function resolveKanjiMeanings(contents, fallback = []) {
  const original = strings(fallback).filter(value => !placeholder(value));
  const printedEnglish = original.filter(hasEnglishText);
  const candidates = (contents ?? []).filter(content => !describesExampleWord(content)).filter(isKanjiMeaningSupplement);
  // A WaniKani primary meaning was chosen deliberately as the one study gloss, so it
  // replaces the book's English wording instead of only filling a missing meaning.
  const wanikani = candidates.find(content => content.payloadJson?.addedBy === 'wanikani');
  if (wanikani) {
    const meanings = strings(wanikani.payloadJson.selectedMeanings);
    return { meanings, text: meanings.join(' · '), source: 'supplement', englishGloss: meanings.some(isEnglishGloss), supplement: wanikani, original };
  }
  if (printedEnglish.length) return { meanings: printedEnglish, text: printedEnglish.join(' · '), source: 'book', englishGloss: true, supplement: null, original };
  const supplement = candidates.sort(compare)[0] ?? null;
  if (!supplement) return { meanings: original, text: original.join(' · '), source: 'book', englishGloss: false, supplement: null, original };
  const meanings = strings(supplement.payloadJson.selectedMeanings);
  return { meanings, text: meanings.join(' · '), source: 'supplement', englishGloss: meanings.some(isEnglishGloss), supplement, original };
}
