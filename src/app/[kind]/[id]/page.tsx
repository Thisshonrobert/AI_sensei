import Link from 'next/link';
import { notFound } from 'next/navigation';
import { itemDetail, itemNeighbors, kanjiRelatedItems } from '@/lib/server/content/catalog';
import { parseKind, titles } from '@/lib/server/content/catalog-input';
import { ContentBlock, name, object } from '@/components/reference';
import { ItemFacts, isTamilExplanation } from '@/components/item-facts';
import { grammarComparisons } from '@/lib/server/content/study.mjs';
import { db } from '@/lib/server/db';
import { Comparisons } from '@/components/study-content';
import { Dictionary } from '@/components/dictionary';
import { resolveKanjiMeanings } from '@/lib/server/content/kanji-meanings.mjs';
import { referencePresentation } from '@/lib/server/content/reference-presentation.mjs';
import { EntryNavigation } from '@/components/entry-navigation';
import { MarkStudied } from '@/components/mark-studied';
import { RecallMode, RecallAnswer, StudyExamples } from '@/components/active-recall';
import { ContrastQuiz } from '@/components/contrast-quiz';
import { comparisonRounds } from '@/lib/contrast';
import { ExamQuestions, GeneratedPractice } from '@/components/exam-questions';
import { generatedPractice, optionNotes, type ExamQuestion } from '@/lib/exam';
import { LOCAL_USER_ID, studyStatus } from '@/lib/server/review/service.mjs';
import { savedContexts } from '@/lib/server/generation/service.mjs';
import { kanjiReferencePayloads, loadWaniKaniReference, storedWaniKaniReference, storedWaniKaniUrl } from '@/lib/server/content/wanikani-mnemonics';
import { KanjiMnemonicSection, KanjiStudyLinks } from '@/components/kanji-study-links';

export default async function Detail({params}: {params: Promise<{kind: string; id: string}>}) {
  const {kind: value, id} = await params;const kind = parseKind(value);if (!kind) notFound();
  const item = await itemDetail(kind, id);if (!item) notFound();
  const contents = item.contentLinks.map(({content}) => content);
  // A complete stored WaniKani reference is local and exact; only ask the API when it is absent.
  const stored = item.kanji ? storedWaniKaniReference(item.kanji.glyph, contents) : null;
  const [neighbors, comparisons, completion, contexts, related, official] = await Promise.all([
    itemNeighbors(kind,id,item.createdAt), kind==='grammar'?grammarComparisons(db,id):[], studyStatus(db,LOCAL_USER_ID,id),
    kind==='vocabulary'?savedContexts(db,LOCAL_USER_ID,id):[],
    item.kanji ? kanjiRelatedItems(item.id, item.kanji.glyph, contents) : null,
    item.kanji && !stored ? loadWaniKaniReference(item.kanji.glyph, process.env.WANIKANI_API_TOKEN) : null,
  ]);
  const storedUrl = !stored && official === undefined && item.kanji ? storedWaniKaniUrl(item.kanji.glyph, contents) : undefined;
  const mnemonic = stored ?? official ?? (storedUrl ? { url: storedUrl } : null);
  const english = item.contentLinks.find(({content}) => content.kind === 'explanation' && content.status === 'approved' && object(content.payloadJson).kind === 'generatedEnglishExplanation')?.content;
  const otherReferences = item.contentLinks.filter(({content}) => content.id !== english?.id && !isTamilExplanation(content));
  const isExam=({content}: (typeof otherReferences)[number]) => object(content.payloadJson).kind === 'pastExamQuestion';
  const isPractice=({content}: (typeof otherReferences)[number]) => object(content.payloadJson).kind === 'generatedGrammarPractice';
  const practice = item.grammar ? otherReferences.filter(isPractice)
    .filter(({content:c}) => c.kind==='question' && c.origin==='generated' && c.status==='draft')
    .map(({content}) => generatedPractice(content.payloadJson)).find(q => q !== undefined) : undefined;
  const questions=otherReferences.filter(link => link.content.kind==='question' && !isExam(link) && !isPractice(link));
  const examLinks = otherReferences.filter(isExam);
  const explanations = examLinks.length ? await db.content.findMany({
    where: { parentContentId: { in: examLinks.map(l=>l.content.id) }, kind:'explanation', origin:'generated',
      status:'draft', successor:null, payloadJson:{path:['kind'],equals:'pastExamOptionNotes'} },
    select: {parentContentId:true, payloadJson:true},
  }) : [];
  const exam=(role: string) => examLinks.filter(link => link.role===role).map(({content}) => {
    const q = content.payloadJson as unknown as ExamQuestion;
    const child = explanations.find(e=>e.parentContentId===content.id);
    return {...q, notes:optionNotes(q,content.revision,child?.payloadJson)};
  }).sort((a,b) => b.examId.localeCompare(a.examId));
  // Highlights must use the English meaning actually shown (book or approved supplement), not the raw book field.
  const shownMeanings=item.kanji?resolveKanjiMeanings(contents,item.kanji.meaningsJson).meanings.flatMap(m=>m.split(/[\/;,]/).map(x=>x.trim()).filter(x=>/^[A-Za-z][A-Za-z' -]*$/.test(x))):undefined;
  // Unresolved drafts still feed sentence supplements inside referencePresentation, but are never shown as their own boxes.
  const references=referencePresentation(otherReferences.filter(({content}) => content.kind!=='question').map(link=>link.content)).filter(({content}) => content.status!=='draft');
  const rounds = comparisonRounds(comparisons);
  return <><Link className="back" href={`/${kind}`}>← {titles[kind]}</Link><EntryNavigation kind={kind} {...neighbors}><h1 lang="ja" className="japanese item-title">{name(item)}</h1></EntryNavigation>
    {rounds.length > 0 && <ContrastQuiz key={id} rounds={rounds} />}
    <RecallMode key={id}>
    <RecallAnswer kind={kind}>
    <ItemFacts item={item} primaryKanjiMeaning={mnemonic?.primaryMeaning}/>
    <MarkStudied itemId={id} initial={completion}/>
    <Comparisons comparisons={comparisons}/>
    {contexts.length>0&&<section><h2>Saved sentence contexts</h2>{contexts.map(c=><article className="study-example" key={`${c.contentId}-${c.sentenceId}`}><p className="field-label">Generated · human-reviewed revision {c.revision}</p><p className="japanese sentence" lang="ja">{c.japanese}</p>{c.translation&&<details><summary>Sentence translation</summary><p>{c.translation}</p></details>}</article>)}</section>}
    {item.kanji && <KanjiMnemonicSection reference={mnemonic} payloads={kanjiReferencePayloads(contents)} displayedMeanings={shownMeanings ?? []}/>}
    {related && <>
      <KanjiStudyLinks id="similar-kanji" title="Visually similar kanji" entries={related.similar}/>
      <KanjiStudyLinks id="found-in-vocabulary" title="Found in vocabulary" entries={related.vocabulary}/>
    </>}
    <section><h2>Examples &amp; study notes</h2>{references.length ? <StudyExamples itemId={id} entries={references.map(({content,reading,supplement}) => ({
      id: content.id,
      eligible: content.kind === 'sentence' && content.status === 'approved' && !content.successor && !!object(content.payloadJson).japanese,
      block: <ContentBlock content={content} grammarExample={item.grammar?.pattern} targetMeanings={shownMeanings} meaningSupplement={supplement} displayReading={reading} showEvidence={false} showMnemonic={!mnemonic && (!item.kanji || content.status !== 'approved' || !!content.successor)} showRadicals={!item.kanji}/>
    }))}/> : <p className="empty">No examples supplied.</p>}{item.contentLinks.length===120 && <p className="notice">Showing the first 120 linked references. Browse sources for more.</p>}</section>
    <ExamQuestions tested={exam('target')} mentioned={exam('mention')}/>
    {practice && <GeneratedPractice key={practice.examId} question={practice}/>}
    {questions.length>0 && <details><summary>Reference questions · {questions.length}</summary>{questions.map(({content}) => <ContentBlock key={content.id} content={content} showEvidence={false}/>)}</details>}
    <Dictionary itemId={id}/>
    </RecallAnswer>
    </RecallMode>
  </>;
}
