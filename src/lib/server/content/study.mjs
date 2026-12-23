import { z } from 'zod';
import { savedContexts } from '../generation/service.mjs';
import { exampleGloss, exampleMeaningSupplement, exampleWordKey, exampleWordMeanings } from './example-word-meanings.mjs';
import kanjidic from './kanjidic-kunyomi.json' with { type: 'json' };
const uuid=z.string().uuid();
export const comparisonSchema=z.object({explanationType:z.literal('grammar_comparison'),grammarItemIds:z.array(uuid).length(2),difference:z.string().trim().min(1).max(4000),examples:z.array(z.object({grammarItemId:uuid,contentId:uuid})).length(2)}).passthrough().refine(p=>new Set(p.grammarItemIds).size===2&&new Set(p.examples.map(e=>e.grammarItemId)).size===2&&p.examples.every(e=>p.grammarItemIds.includes(e.grammarItemId)));
const sources={where:{verificationStatus:'verified'},take:12,select:{id:true,sourceId:true,printedPage:true,source:{select:{title:true,sourceType:true}}}};
const contentSelect={id:true,origin:true,kind:true,status:true,payloadJson:true,sourceEntries:sources};
const text=v=>typeof v==='string'?v:'';
const words=v=>Array.isArray(v)?v.filter(x=>typeof x==='string'):[];
const verifiedCurrent={verificationStatus:'verified',successor:null};
export async function kanjiExampleWords(tx,itemId) {
 return usableExampleWords(await tx.sourceEntry.findMany({where:{itemId,curriculumRole:'core_kanji',...verifiedCurrent},select:{originalPayloadJson:true},orderBy:{revision:'desc'},take:5}));
}
// Same words as kanjiExampleWords for many kanji in one query.
export async function kanjiExampleWordsFor(tx,itemIds) {
 const grouped=new Map(itemIds.map(id=>[id,[]]));
 for(const entry of await tx.sourceEntry.findMany({where:{itemId:{in:itemIds},curriculumRole:'core_kanji',...verifiedCurrent},select:{itemId:true,originalPayloadJson:true},orderBy:{revision:'desc'}}))grouped.get(entry.itemId).push(entry);
 return new Map([...grouped].map(([id,entries])=>[id,usableExampleWords(entries.slice(0,5))]));
}
function usableExampleWords(entries) {
 for(const entry of entries) {
  const exampleWords=entry.originalPayloadJson?.example_words;
  if(!Array.isArray(exampleWords))continue;
  const usable=exampleWords.filter(word=>word&&typeof word.word==='string'&&word.word.trim()).map(word=>({word:word.word,reading:text(word.reading),meaning:exampleGloss(word.translation)||exampleGloss(word.meanings)}));
  if(usable.length)return usable;
 }
 return [];
}
async function flashcardWords(db,itemId,glyph,exampleWords){
 const sourceWords=(exampleWords??await kanjiExampleWords(db,itemId)).filter(entry=>entry.word.includes(glyph)&&entry.reading.trim());
 const missing=sourceWords.filter(entry=>!entry.meaning);
 const supplements=missing.length?await db.content.findMany({
  where:{kind:'explanation',status:'approved',successor:null,items:{some:{itemId}},
   OR:missing.map(({word})=>({payloadJson:{path:['originalJapanese'],equals:word}}))},
  select:{kind:true,status:true,payloadJson:true},
 }):[];
 const resolved=sourceWords.map(entry=>{
  if(entry.meaning)return entry;
  const supplement=exampleMeaningSupplement(entry.word,entry.reading,supplements);
  return {...entry,meaning:exampleGloss(supplement?.payloadJson.selectedMeanings)};
 });
 const exact=await exampleWordMeanings(db,resolved.filter(entry=>!entry.meaning));
 const examples=new Map();
 for(const entry of resolved){
  const meaning=entry.meaning||exact[exampleWordKey(entry.word,entry.reading)];
  if(meaning&&!examples.has(entry.word))examples.set(entry.word,{...entry,meaning});
  if(examples.size===2)return [...examples.values()];
 }
 const vocabulary=await db.vocabulary.findMany({
  where:{writtenForm:{contains:glyph,notIn:[...examples.keys()]},item:{status:'approved',sourceEntries:{some:verifiedCurrent}}},
  select:{writtenForm:true,reading:true},
  orderBy:[{writtenForm:'asc'},{itemId:'asc'}],take:12,
 });
 const related=vocabulary.map(({writtenForm:word,reading})=>({word,reading}));
 const meanings=await exampleWordMeanings(db,related);
 for(const {word,reading} of related){
  const meaning=meanings[exampleWordKey(word,reading)];
  if(meaning&&!examples.has(word))examples.set(word,{word,reading,meaning});
  if(examples.size===2)break;
 }
 return [...examples.values()];
}
function example(c){const p=c.payloadJson;return {id:c.id,japanese:text(p.japanese),reading:text(p.reading),translation:text(p.translation),origin:c.origin,sources:c.sourceEntries};}
export async function grammarComparisons(db,itemId){
 const candidates=await db.content.findMany({where:{kind:'explanation',status:'approved',successor:null,items:{some:{itemId}},payloadJson:{path:['explanationType'],equals:'grammar_comparison'}},take:10,orderBy:{id:'asc'},select:{...contentSelect,items:{select:{itemId:true}}}});
 const results=[];
 for(const c of candidates){
  const parsed=comparisonSchema.safeParse(c.payloadJson);if(!parsed.success)continue;const p=parsed.data;
  if(!p.grammarItemIds.includes(itemId)||!p.grammarItemIds.every(id=>c.items.some(l=>l.itemId===id)))continue;
  const patterns=await db.item.findMany({where:{id:{in:p.grammarItemIds},kind:'grammar',status:'approved'},take:2,select:{id:true,revision:true,grammar:{select:{pattern:true}}}});
  if(p.grammarItemRevisions&&patterns.some(pattern=>p.grammarItemRevisions[pattern.id]!==pattern.revision))continue;
  const sentences=await db.content.findMany({where:{id:{in:p.examples.map(e=>e.contentId)},kind:'sentence',status:'approved',successor:null},take:2,select:{...contentSelect,items:{select:{itemId:true}}}});
  if(patterns.length!==2||sentences.length!==2||p.examples.some(e=>!sentences.some(s=>s.id===e.contentId&&s.items.some(l=>l.itemId===e.grammarItemId)&&text(s.payloadJson.japanese))))continue;
  results.push({id:c.id,difference:p.difference,origin:c.origin,sources:c.sourceEntries,patterns:p.grammarItemIds.map(id=>({itemId:id,pattern:patterns.find(x=>x.id===id).grammar.pattern,example:example(sentences.find(s=>s.id===p.examples.find(e=>e.grammarItemId===id).contentId))}))});
 }
 return results;
}
const storedReadings=(kanji,typed)=>({on:words(typed.onReadingsJson??kanji.onReadingsJson),kun:words(typed.kunReadingsJson??kanji.kunReadingsJson)});
// Readings and example words only: the back of a kanji recall card, without the rest of the study reference.
export async function kanjiFlashcard(db,card,kanji,typed,exampleWords){
 let readings=storedReadings(kanji,typed);
 if(!readings.kun.some(reading=>reading.trim())){
  const current=words(kanji.kunReadingsJson).filter(reading=>reading.trim());
  const reference=kanjidic.readings[kanji.glyph]??[];
  readings={...readings,kun:current.length?current:reference,...(!current.length&&reference.length?{kunSource:'kanjidic2'}:{})};
 }
 return {readings,wordExamples:await flashcardWords(db,card.itemId,kanji.glyph,exampleWords)};
}
export async function studyContent(db,card){
 const item=await db.item.findFirst({where:{id:card.itemId,status:'approved'},select:{kind:true,revision:true,vocabulary:{select:{usageJson:true}},kanji:{select:{glyph:true,onReadingsJson:true,kunReadingsJson:true}},grammar:{select:{formationRulesJson:true,explanationEn:true,explanationJa:true}},contentLinks:{where:{content:{status:'approved',successor:null,kind:{in:['sentence','explanation']}}},take:20,orderBy:{contentId:'asc'},select:{content:{select:contentSelect}}},sourceEntries:sources}});
 if(!item)return null;
 const pinned=Number.isInteger(card.promptSpecJson.itemRevision)?await db.itemRevision.findUnique({where:{itemId_revision:{itemId:card.itemId,revision:card.promptSpecJson.itemRevision}},select:{typedJson:true,fieldOriginsJson:true}}):null;
 const typed=pinned?.typedJson||{};
 const examples=item.contentLinks.filter(l=>l.content.kind==='sentence'&&text(l.content.payloadJson.japanese)).slice(0,6).map(l=>example(l.content));
 const result={examples,sources:item.sourceEntries};
 if(card.userId&&item.vocabulary)result.savedContexts=await savedContexts(db,card.userId,card.itemId);
 if(item.kanji){
  if(card.objective==='kanji_meaning')Object.assign(result,await kanjiFlashcard(db,card,item.kanji,typed));
  else result.readings=storedReadings(item.kanji,typed);
 }
 if(item.grammar){
  const question=card.contentId?await db.content.findFirst({where:{id:card.contentId,status:'approved',kind:'question'},select:contentSelect}):null;
  const authored=question?await db.content.findFirst({where:{parentContentId:question.id,kind:'explanation',status:'approved',successor:null},orderBy:{id:'asc'},select:contentSelect}):null;
  const rationale=text(question?.payloadJson.rationale)||text(authored?.payloadJson.rationale);
  const formation=Array.isArray(typed.formationRulesJson)?typed.formationRulesJson.map(r=>text(r.sourceWording)||text(r.label)).filter(Boolean):[];
  const field=typed.explanationEn?'explanationEn':'explanationJa';
  const originId=pinned?.fieldOriginsJson?.[field];
  const evidence=typeof originId==='string'?await db.sourceEntry.findUnique({where:{id:originId},select:{id:true,sourceId:true,printedPage:true,source:{select:{title:true,sourceType:true}},content:{select:{origin:true}}}}):null;
  const direct=text(question?.payloadJson.rationale);
  result.grammar={formation,guidance:rationale||text(typed.explanationEn)||text(typed.explanationJa),guidanceLabel:rationale?'Why this fits':'General guidance',guidanceOrigin:rationale?(direct?question.origin:authored.origin):(evidence?.content?.origin||evidence?.source.sourceType||'Source'),sources:rationale?(direct?question.sourceEntries:authored.sourceEntries):(evidence?[evidence]:item.sourceEntries),comparisons:await grammarComparisons(db,card.itemId)};
 }
 return result;
}
