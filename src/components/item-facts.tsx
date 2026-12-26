import { GrammarSentence } from './grammar-example';
import type { Prisma } from '@prisma/client';
import { VocabularyComponents } from './vocabulary-components';
import type { itemDetail } from '@/lib/server/content/catalog';
import { resolveKanjiMeanings } from '@/lib/server/content/kanji-meanings.mjs';
import { kanjiConnection, connectionForItem } from '@/lib/server/content/kanji-connections.mjs';
import { Citations, Fact, Origin, object, text } from './reference';

type DetailItem = NonNullable<Awaited<ReturnType<typeof itemDetail>>>;
function supplied(value:string) { return value.trim() && !/^(?:not supplied|not_supplied)$/i.test(value.trim()); }
function KanjiMeanings({item}:{item:DetailItem}) {
  const resolved=resolveKanjiMeanings(item.contentLinks.map(({content})=>content),item.kanji?.meaningsJson);
  const supplement=resolved.supplement,p=object(supplement?.payloadJson ?? null);
  const wanikani=p.addedBy==='wanikani';
  const dictionary=supplement?.sourceEntries.some(entry=>entry.source.sourceType==='dictionary') ?? false;
  const original=resolved.original.join(' · ');
  return <div className="fact" data-kanji-meanings data-meaning-source={wanikani?'wanikani':resolved.source}><dt>{wanikani?'Primary meaning':'Selected meanings'}</dt><dd>{resolved.text || <span className="muted">Not supplied</span>}
    {supplement && <>{' '}{wanikani ? <span className="badge" data-wanikani-gloss>WaniKani</span> : dictionary ? <span className="badge" data-dictionary-gloss>Dictionary</span> : <Origin origin={supplement.origin}/>}{p.addedBy === 'AI' && <span className="badge generated" data-ai-addition>Added by AI</span>}
      {original && original !== resolved.text && <details data-book-wording><summary>Original book wording</summary><p lang="ja">{original}</p></details>}
      {p.addedBy === 'AI' && text(p.acceptedLimitations) && <p className="notice" data-ai-limitations>AI addition accepted by you. Source meaning not independently verified: {text(p.acceptedLimitations)}</p>}
      {!wanikani && p.addedBy !== 'AI' && text(p.acceptedLimitations) && <p className="notice" data-dictionary-limitations>{text(p.acceptedLimitations)}</p>}
      {supplement.sourceEntries.length > 0 && <details><summary>Meaning evidence</summary><Citations citations={supplement.sourceEntries}/></details>}</>}
  </dd></div>;
}
// AI-generated spoken-Tamil study aid (scripts/generate-tamil-grammar.mjs); always labelled, never book wording.
export const isTamilExplanation=(content:{kind:string;status:string;payloadJson:Prisma.JsonValue})=>content.kind==='explanation' && content.status==='approved' && object(content.payloadJson).kind==='generatedTamilExplanation';
function TamilExplanation({item}:{item:DetailItem}) {
  const content=item.contentLinks.find(({content})=>isTamilExplanation(content))?.content;
  if(!content)return null;
  const p=object(content.payloadJson), meaning=object(p.meaning ?? null), example=object(p.example ?? null);
  return <><div className="fact"><dt>English explanation</dt><dd><Origin origin={content.origin}/>
    {text(meaning.english) && <div lang="en"><strong data-english-cue>{text(meaning.english)}</strong></div>}
    {text(p.note) && <p lang="en">{text(p.note)}</p>}
  </dd></div>
  <div className="fact" data-tamil-explanation><dt>Tamil explanation<br/><span className="badge generated" data-ai-addition>Added by AI</span></dt><dd>
    <strong lang="ta" data-tamil-cue>{text(meaning.tamil)}</strong>
    {text(p.nuance) && <p lang="ta">{text(p.nuance)}</p>}
    {text(example.japanese) && <div className="tamil-example">
      <GrammarSentence pattern={item.grammar!.pattern} sentence={text(example.japanese)}/>
      {text(example.english) && <div lang="en">{text(example.english)}</div>}
      <div lang="ta">{text(example.tamil)}</div>
    </div>}
  </dd></div></>;
}
export function ItemFacts({item,primaryKanjiMeaning}:{item:DetailItem;primaryKanjiMeaning?:string}) {
  const v=item.vocabulary,k=item.kanji,g=item.grammar;
  const generatedConnection=connectionForItem(item,item.contentLinks.map(l=>l.content));
  const connection=generatedConnection || (v ? kanjiConnection(v.writtenForm,v.reading) : null);
  const english=item.contentLinks.find(({content}) => content.kind==='explanation' && content.status==='approved' && object(content.payloadJson).kind==='generatedEnglishExplanation')?.content;
  return <>
    <dl className="facts">
      {v && <><Fact label="Reading" value={v.reading}/><Fact label="Selected meaning" value={resolveKanjiMeanings(item.contentLinks.map(({content})=>content),v.meaningEn).text}/>{supplied(v.partOfSpeech) && <Fact label="Part of speech" value={v.partOfSpeech}/>}</>}
      {k && <>{primaryKanjiMeaning ? <div className="fact" data-kanji-meanings data-meaning-source="wanikani"><dt>Primary meaning</dt><dd>{primaryKanjiMeaning}{' '}<span className="badge">WaniKani</span></dd></div> : <KanjiMeanings item={item}/>}<Fact label="On’yomi" value={text(k.onReadingsJson)}/><Fact label="Kun’yomi" value={text(k.kunReadingsJson)}/></>}
      {g && <><TamilExplanation item={item}/>
        {g.explanationJa && <Fact label="Japanese explanation" value={g.explanationJa}/>}
        {g.explanationEn ? <Fact label="Additional English explanation" value={g.explanationEn}/> : english && <div className="fact" data-english-explanation><dt>Additional English explanation</dt><dd><Origin origin={english.origin}/><p data-explanation-text>{text(object(english.payloadJson).translation)}</p></dd></div>}
        <Fact label="Formation" value={Array.isArray(g.formationRulesJson) ? g.formationRulesJson.map(r => text(object(r).sourceWording) || text(object(r).label)).filter(Boolean).join('\n') : ''}/>
      </>}
    </dl>
    {v && <section aria-label="Kanji in this word"><h3>Kanji in this word</h3><VocabularyComponents item={item}/>{connection && <aside className="kanji-connection"><h4>How the kanji connect</h4><p>{connection}</p>{generatedConnection && <small>AI-generated</small>}</aside>}</section>}
  </>;
}
