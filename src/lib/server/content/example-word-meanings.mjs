import { resolveKanjiMeanings } from './kanji-meanings.mjs';
import { vocabularyComponentAid } from './vocabulary-components.mjs';

const text = value => typeof value === 'string' ? value.trim() : '';
export const exampleWordKey = (word, reading) => `${word}\u0000${reading}`;
export function exampleGloss(value) {
 const resolved = resolveKanjiMeanings([], value);
 return resolved.englishGloss ? resolved.text : '';
}

export function exampleMeaningSupplement(word, reading, references) {
 if (!word || !reading) return null;
 const matches = references.filter(reference => {
  const addition = reference.payloadJson;
  const evidence = addition?.dictionaryEvidence;
  return reference.status === 'approved' && reference.kind === 'explanation' && !reference.successor
   && text(addition?.originalJapanese) === word && exampleGloss(addition?.selectedMeanings)
   && text(evidence?.originalReading || evidence?.reading) === reading;
 });
 return matches.length === 1 ? matches[0] : null;
}

// Only use an unambiguous approved meaning for the exact written form and reading.
export async function exampleWordMeanings(db, examples) {
 const words = [...new Map(examples.filter(({word, reading}) => word && reading)
  .map(({word, reading}) => [exampleWordKey(word, reading), {writtenForm:word, reading}])).values()];
 if (!words.length) return {};
 const rows = await db.vocabulary.findMany({
  where:{item:{status:'approved'},OR:words},
  select:{
   writtenForm:true,reading:true,meaningEn:true,
   item:{select:{revision:true,contentLinks:{
    where:{content:{status:'approved',successor:null,kind:'explanation'}},
    select:{content:{select:{id:true,kind:true,origin:true,status:true,revision:true,createdAt:true,successor:{select:{id:true}},payloadJson:true}}},
   }}},
  },
  take:20,
 });
 const found = new Map();
 for (const row of rows) {
  const contents = row.item.contentLinks.map(link => link.content);
  const resolved = resolveKanjiMeanings(contents, row.meaningEn);
  let meaning = exampleGloss(resolved.meanings);
  if (!meaning) {
   const aid = vocabularyComponentAid({revision:row.item.revision,vocabulary:{writtenForm:row.writtenForm,reading:row.reading}},contents);
   meaning = exampleGloss([...new Set((aid?.components ?? []).flatMap(component => component.meanings))]);
  }
  if (!meaning) continue;
  const key = exampleWordKey(row.writtenForm,row.reading);
  found.set(key,(found.get(key) ?? new Set()).add(meaning));
 }
 return Object.fromEntries([...found].filter(([,meanings]) => meanings.size === 1).map(([key,meanings]) => [key,[...meanings][0]]));
}
