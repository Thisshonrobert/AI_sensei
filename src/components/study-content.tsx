import { GrammarSentence } from './grammar-example';
import Link from 'next/link';
import type { GrammarComparison, StudyContent } from '@/lib/server/content/study.mjs';
import { spaceExample } from '@/lib/server/content/grammar-spacing.mjs';

async function GrammarExample({japanese, reading, pattern}: {pattern?: string; japanese: string; reading?: string}) {
  const spaced = await spaceExample(japanese, reading);
  return <>
    {pattern ? <GrammarSentence pattern={pattern} sentence={spaced.japanese}/> : <p className="japanese sentence grammar-example" lang="ja">{spaced.japanese}</p>}
    {spaced.reading && <p className="reading grammar-example" lang="ja">{spaced.reading}</p>}
  </>;
}
export function Comparisons({comparisons}:{comparisons:GrammarComparison[]}){if(!comparisons.length)return null;return <section aria-label="Grammar comparisons"><h2>Compare with…</h2>{comparisons.map(c=><article key={c.id} className="comparison"><p className="field-label">{c.origin==='book'?'Book':c.origin==='generated'?'Generated · approved':'User · approved'} comparison</p><p>{c.difference}</p><div className="comparison-patterns">{c.patterns.map(p=><div key={p.itemId}><h3><Link href={`/grammar/${p.itemId}`} lang="ja">{p.pattern}</Link></h3><GrammarExample pattern={p.pattern} japanese={p.example.japanese}/>{p.example.translation&&<p>{p.example.translation}</p>}<p className="field-label">{p.example.origin} example</p></div>)}</div></article>)}</section>;}
export function StudyBack({study}:{study:StudyContent|null|undefined}){if(!study)return null;return <section className="study-back" aria-label="Stored study reference">
 {study.savedContexts?.length? <section><h3>Saved sentence contexts</h3>{study.savedContexts.map(c=><article key={`${c.contentId}-${c.sentenceId}`}><p className="field-label">Generated · human-reviewed supplement</p><p className="japanese sentence" lang="ja">{c.japanese}</p>{c.translation&&<details><summary>Sentence translation</summary><p>{c.translation}</p></details>}</article>)}</section>:null}
 {study.readings&&<div><h3>Readings</h3><p lang="ja">On: {study.readings.on.join(' · ')||'Not supplied'} · Kun: {study.readings.kun.join(' · ')||'Not supplied'}</p></div>}
 {study.grammar&&<><h3>Formation</h3>{study.grammar.formation.length?study.grammar.formation.map((f,i)=><p lang="ja" key={i}>{f}</p>):<p className="muted">Formation not supplied.</p>}<h3>{study.grammar.guidanceLabel}</h3><p>{study.grammar.guidance||'Approved explanation unavailable.'}</p><p className="field-label">{study.grammar.guidanceOrigin} guidance</p><Comparisons comparisons={study.grammar.comparisons}/></>}
 <h3>Examples &amp; vocabulary</h3>{study.examples.length?study.examples.map(e=><article key={e.id} className="study-example"><p className="field-label">{e.origin==='book'?'Book original':`${e.origin} · approved supplement`}</p>{study.grammar ? <GrammarExample japanese={e.japanese} reading={e.reading}/> : <><p className="japanese sentence" lang="ja">{e.japanese}</p>{e.reading&&<p lang="ja" className="reading">{e.reading}</p>}</>}{e.translation&&<p>{e.translation}</p>}</article>):<p className="muted">No approved examples supplied.</p>}
 </section>;}
