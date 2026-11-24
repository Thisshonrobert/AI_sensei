import test from 'node:test';
import assert from 'node:assert/strict';
import { comparisonSchema, studyContent } from '../src/lib/server/content/study.mjs';
test('grammar comparison requires distinct patterns and one example for each',()=>{
 const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
 const good={explanationType:'grammar_comparison',grammarItemIds:ids,difference:'Different attachments',examples:ids.map((grammarItemId,i)=>({grammarItemId,contentId:`00000000-0000-4000-8000-00000000000${i+3}`}))};
 assert.equal(comparisonSchema.safeParse(good).success,true);
 assert.equal(comparisonSchema.safeParse({...good,grammarItemIds:[ids[0],ids[0]]}).success,false);
 assert.equal(comparisonSchema.safeParse({...good,examples:[good.examples[0],good.examples[0]]}).success,false);
 assert.equal(comparisonSchema.safeParse({...good,difference:''}).success,false);
});

test('kanji study back keeps pinned readings and fills two distinct word examples from verified material', async () => {
 const db={
  item:{findFirst:async()=>({
   kanji:{glyph:'述',onReadingsJson:['ジュツ'],kunReadingsJson:['のべる']},contentLinks:[],sourceEntries:[],
  })},
  itemRevision:{findUnique:async()=>({typedJson:{onReadingsJson:['ジュツ'],kunReadingsJson:['の.べる']}})},
  sourceEntry:{findMany:async({where})=>{
   assert.equal(where.verificationStatus,'verified');
   return [{originalPayloadJson:{example_words:[
    {word:'述べる',reading:'のべる',meanings:['state']},
    {word:'話す',reading:'はなす',meanings:['speak']},
    {word:'記述',reading:null,meanings:[]},
   ]}}];
  }},
  vocabulary:{findMany:async({where})=>{
   if(!where.OR){
    assert.equal(where.writtenForm.contains,'述');
    assert.equal(where.item.sourceEntries.some.verificationStatus,'verified');
   }
   return [
    {writtenForm:'述べる',reading:'のべる',meaningEn:'mention'},
    {writtenForm:'記述',reading:'きじゅつ',meaningEn:'description'},
    {writtenForm:'叙述',reading:'じょじゅつ',meaningEn:'narration'},
   ].map(row=>({...row,item:{revision:1,contentLinks:[]}}));
  }},
 };
 const back=await studyContent(db,{itemId:'synthetic',objective:'kanji_meaning',promptSpecJson:{itemRevision:1}});
 assert.deepEqual(back.readings,{on:['ジュツ'],kun:['の.べる']});
 assert.deepEqual(back.wordExamples,[
  {word:'述べる',reading:'のべる',meaning:'state'},
  {word:'記述',reading:'きじゅつ',meaning:'description'},
 ]);
});

test('kanji review fills an empty pinned kunyomi and replaces a placeholder with the approved example gloss', async () => {
 const db={
  item:{findFirst:async()=>({
   kanji:{glyph:'謝',onReadingsJson:['シャ'],kunReadingsJson:['あやま(る)']},sourceEntries:[],
   contentLinks:[],
  })},
  itemRevision:{findUnique:async()=>({typedJson:{onReadingsJson:['シャ'],kunReadingsJson:[]}})},
  content:{findMany:async({where})=>{
   assert.equal(where.status,'approved');
   assert.equal(where.successor,null);
   return [{kind:'explanation',status:'approved',payloadJson:{
    originalJapanese:'謝罪',selectedMeanings:['apology'],dictionaryEvidence:{reading:'しゃざい'},
   }}];
  }},
  sourceEntry:{findMany:async()=>[{originalPayloadJson:{example_words:[
   {word:'謝罪',reading:'しゃざい',meanings:['Meaning not supplied by source']},
   {word:'感謝',reading:'かんしゃ',meanings:[]},
  ]}}]},
  vocabulary:{findMany:async({where})=>where.OR?[{
   writtenForm:'感謝',reading:'かんしゃ',meaningEn:'Meaning not supplied by source',
   item:{revision:1,contentLinks:[{content:{id:'gloss',kind:'explanation',status:'approved',payloadJson:{
    kind:'dictionaryFieldSupplement',fieldPath:'meaning_en',selectedMeanings:['gratitude'],
   }}}]},
  }]:[]},
 };
 const back=await studyContent(db,{itemId:'synthetic',objective:'kanji_meaning',promptSpecJson:{itemRevision:1}});
 assert.deepEqual(back.readings.kun,['あやま(る)']);
 assert.deepEqual(back.wordExamples,[
  {word:'謝罪',reading:'しゃざい',meaning:'apology'},
  {word:'感謝',reading:'かんしゃ',meaning:'gratitude'},
 ]);
});

test('kanji review labels KANJIDIC2 kunyomi when the study record has none', async () => {
 const db={
  item:{findFirst:async()=>({kanji:{glyph:'述',onReadingsJson:['ジュツ'],kunReadingsJson:[]},contentLinks:[],sourceEntries:[]})},
  sourceEntry:{findMany:async()=>[]},
  vocabulary:{findMany:async()=>[]},
 };
 const back=await studyContent(db,{itemId:'synthetic',objective:'kanji_meaning',promptSpecJson:{}});
 assert.deepEqual(back.readings,{on:['ジュツ'],kun:['の.べる'],kunSource:'kanjidic2'});
});
