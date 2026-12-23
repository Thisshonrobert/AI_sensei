import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGrammarChoices, buildKanjiMeaningChoices, buildKanjiReadingChoices, buildVocabChoices } from '../src/lib/server/review/choices.mjs';

const target={itemId:'t',writtenForm:'試験',reading:'しけん',meaning:'examination',acceptedGlosses:['exam'],partOfSpeech:'noun'};
const candidates=[
 {itemId:'a',writtenForm:'時間',reading:'じかん',meaning:'time',partOfSpeech:'noun'},
 {itemId:'b',writtenForm:'事件',reading:'じけん',meaning:'incident',partOfSpeech:'noun'},
 {itemId:'c',writtenForm:'用事',reading:'ようじ',meaning:'errand',partOfSpeech:'noun'},
];

test('vocabulary options never repeat a reading or an English meaning',()=>{
 const set=buildVocabChoices({target,candidates,seed:'session:card:0'});
 assert.ok(set);
 assert.equal(set.choices.length,4);
 assert.equal(new Set(set.choices.map(c=>c.reading)).size,4);
 assert.equal(new Set(set.choices.map(c=>c.meaning)).size,4);
 const correct=set.choices.find(c=>c.id===set.correctChoiceId);
 assert.equal(correct.reading,'しけん');
 assert.equal(correct.meaning,'examination');
});

test('vocabulary decoys that share a reading or a gloss with another option are avoided',()=>{
 const clashing=[
  {itemId:'d',writtenForm:'私見',reading:'しけん',meaning:'personal opinion',partOfSpeech:'noun'},
  {itemId:'e',writtenForm:'検査',reading:'けんさ',meaning:'examination (medical)',partOfSpeech:'noun'},
  {itemId:'f',writtenForm:'時刻',reading:'じこく',meaning:'time of day',partOfSpeech:'noun'},
 ];
 for(let i=0;i<50;i++){
  const {choices}=buildVocabChoices({target,candidates:[...clashing,...candidates],seed:`s${i}`});
  assert.equal(choices.length,4);
  assert.equal(choices.filter(c=>c.reading==='しけん').length,1);
  assert.equal(choices.filter(c=>c.meaning.includes('examination')).length,1);
  assert.equal(choices.filter(c=>/\btime\b/.test(c.meaning)).length,1);
 }
});

test('choice construction is deterministic and never uses the prompt word',()=>{
 const first=buildVocabChoices({target,candidates,seed:'same'});
 const second=buildVocabChoices({target,candidates,seed:'same'});
 assert.deepEqual(first,second);
 assert.equal(first.choices.some(c=>c.meaning===target.writtenForm),false);
 assert.match(first.fingerprint,/^[a-f0-9]{16}$/);
 // Fewer than four unique options is still a valid set when at least one real decoy exists.
 const thin=buildVocabChoices({target,candidates:[candidates[0]],seed:'x'});
 assert.ok(thin);assert.equal(thin.choices.length,2);
 assert.equal(new Set(thin.choices.map(c=>`${c.reading}|${c.meaning}`)).size,2);
 assert.equal(buildVocabChoices({target,candidates:[],seed:'x'}),null,'no decoy at all means no choice set');
});

const dictionary=new Map([
 ['価値',[{readings:['かち'],senses:[{meanings:['value','worth','merit']}]}]],
 ['条件',[{readings:['じょうけん'],senses:[{meanings:['condition','term','requirement']}]}]],
 ['種類',[{readings:['しゅるい'],senses:[{meanings:['variety','kind','type']}]}]],
 ['リーダー',[{readings:['リーダー'],senses:[{meanings:['leader']}]}]],
]);
const lookup=async form=>dictionary.get(form)||[];
const kanjiTarget={itemId:'t',glyph:'価',meaning:'Value',meanings:['Value'],onReadings:['か'],kunReadings:['あたい']};
const kanjiCandidates=[
 {itemId:'a',glyph:'条',meanings:['条件'],onReadings:['じょう'],kunReadings:[]},
 {itemId:'b',glyph:'般',meanings:['種類'],onReadings:['はん'],kunReadings:[]},
 {itemId:'c',glyph:'将',meanings:['リーダー'],onReadings:['しょう'],kunReadings:[]},
];
const examplesFor=async item=>item.itemId==='t'?[{word:'価値',reading:'かち'}]:[];

test('kanji meaning options pair an English meaning with a hiragana reading and stay distinct',async()=>{
 const first=await buildKanjiMeaningChoices({target:kanjiTarget,candidates:kanjiCandidates,seed:'k',lookup,examplesFor});
 assert.ok(first);
 assert.equal(first.choices.length,4);
 assert.equal(new Set(first.choices.map(choice=>choice.reading)).size,4);
 assert.equal(new Set(first.choices.map(choice=>choice.meaning)).size,4);
 for(const choice of first.choices){
  assert.match(choice.reading,/^[\u3041-\u309fー]+$/u);
  assert.match(choice.meaning,/^[a-z]/);
 }
 const correct=first.choices.find(choice=>choice.id===first.correctChoiceId);
 assert.equal(correct.reading,'かち');
 assert.equal(correct.meaning,'value');
 assert.deepEqual(first,await buildKanjiMeaningChoices({target:kanjiTarget,candidates:kanjiCandidates,seed:'k',lookup,examplesFor}));
 assert.equal(await buildKanjiMeaningChoices({target:kanjiTarget,candidates:[],seed:'x',lookup,examplesFor}),null);
});

test('a Japanese source gloss becomes a bilingual option and an unresolvable meaning returns no set',async()=>{
 const target={itemId:'j',glyph:'条',meaning:'条件',meanings:['条件'],onReadings:['じょう'],kunReadings:[]};
 const candidates=[
  {itemId:'t',glyph:'価',meaning:'Value',meanings:['Value'],onReadings:['か'],kunReadings:['あたい']},
  {itemId:'b',glyph:'般',meanings:['種類'],onReadings:['はん'],kunReadings:[]},
  {itemId:'c',glyph:'将',meanings:['リーダー'],onReadings:['しょう'],kunReadings:[]},
 ];
 const set=await buildKanjiMeaningChoices({target,candidates,seed:'j',lookup,examplesFor});
 assert.ok(set);
 const correct=set.choices.find(choice=>choice.id===set.correctChoiceId);
 assert.equal(correct.meaning,'condition');
 assert.equal(correct.reading,'じょうけん');
 assert.equal(await buildKanjiMeaningChoices({target:{itemId:'x',glyph:'x',meaning:'unknown',meanings:['unknown']},candidates:[],seed:'x',lookup,examplesFor}),null);
});

test('kanji reading options are distinct and fall back when the pool is too small',()=>{
 const reading=buildKanjiReadingChoices({target:{itemId:'t',reading:'しけん'},candidates:[{itemId:'a',reading:'じかん'},{itemId:'b',reading:'じけん'},{itemId:'c',reading:'ようじ'}],seed:'r'});
 assert.ok(reading);
 assert.equal(reading.choices.length,4);
 assert.equal(new Set(reading.choices.map(choice=>choice.reading)).size,4);
});

test('a kanji set never mixes a bare kanji reading with word readings',async()=>{
 // 試 has no example word whose gloss matches "test", so the correct option falls back to
 // the kanji reading. Every decoy must then be a bare reading too, otherwise the only
 // single-reading option is obviously the answer.
 const bareLookup=async()=>[];
 const bareTarget={itemId:'t',glyph:'試',meaning:'test',meanings:['test'],onReadings:['し'],kunReadings:['ためす']};
 const bareCandidates=[
  {itemId:'a',glyph:'書',meanings:['write'],onReadings:['しょ'],kunReadings:['かく']},
  {itemId:'b',glyph:'読',meanings:['read'],onReadings:['どく'],kunReadings:['よむ']},
  {itemId:'c',glyph:'験',meanings:['verify'],onReadings:['けん'],kunReadings:['あかす']},
 ];
 const set=await buildKanjiMeaningChoices({target:bareTarget,candidates:bareCandidates,seed:'b',lookup:bareLookup,examplesFor:async()=>[]});
 assert.ok(set);
 const correct=set.choices.find(choice=>choice.id===set.correctChoiceId);
 assert.equal(correct.reading,'ためす');
 const bareReadings=new Set(['ためす','し','かく','しょ','よむ','どく','けん','あかす']);
 for(const choice of set.choices)assert.ok(bareReadings.has(choice.reading),`${choice.reading} is not a bare kanji reading`);
});

test('grammar cloze options are other grammar points forms and never accepted alternatives',()=>{
 const target={response:'もの',alternatives:['equivalent answer']};
 const candidates=[{response:'もの'},{response:'もの'},{response:'もの'},{response:'わけ'},{response:'equivalent answer'}];
 const first=buildGrammarChoices({target,candidates,seed:'g'});
 assert.ok(first);
 assert.equal(first.format,'grammar_cloze');
 // もの duplicates and the card's own accepted alternative are removed, leaving one decoy.
 assert.equal(first.choices.length,2);
 assert.equal(new Set(first.choices.map(c=>c.reading)).size,2);
 const correct=first.choices.find(c=>c.id===first.correctChoiceId);
 assert.equal(correct.reading,'もの');
 assert.ok(first.choices.some(c=>c.reading==='わけ'));
 assert.deepEqual(first,buildGrammarChoices({target,candidates,seed:'g'}));
 assert.equal(buildGrammarChoices({target:{response:''},candidates,seed:'g'}),null);
});

test('a kanji set rebuilds identically once its dictionary entries are cached',async()=>{
 // The server rebuilds each set when the answer arrives; a cache-dependent lookup budget would reject it.
 const many=Array.from({length:60},(_,i)=>({itemId:`m${i}`,glyph:String.fromCodePoint(0x5000+i),meanings:[`cached${i}`],onReadings:[],kunReadings:[]}));
 const words=async({glyph})=>[{word:`${glyph}語`,reading:'ご'}];
 const slow=async form=>form==='価値'?dictionary.get('価値'):[];
 const build=()=>buildKanjiMeaningChoices({target:kanjiTarget,candidates:[...many,...kanjiCandidates],seed:'cache',lookup:async form=>dictionary.get(form)||slow(form),examplesFor:async item=>item.itemId==='t'?[{word:'価値',reading:'かち'}]:words(item)});
 const first=await build();
 for(let i=0;i<4;i++)assert.deepEqual(await build(),first);
});
