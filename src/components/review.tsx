'use client';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { ResponseInput, SessionSheet, SheetQuestion } from '@/lib/server/review/service.mjs';
import { Dictionary } from './dictionary';

type Sheet=SessionSheet&{contentGaps?:number;empty?:boolean};
const labels:Record<string,string>={vocab_reading_meaning:'Vocabulary · reading + meaning',kanji_meaning:'Core kanji · reading + meaning',kanji_reading_context:'Core kanji · whole-word reading',grammar_cloze:'Grammar · contextual cloze'};
const keyOf=({card}:SheetQuestion)=>`${card.id}:${card.stateVersion}`;
class Rejected extends Error {}
async function call<T>(body?:unknown):Promise<T>{
 const result=await fetch('/api/review',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const data=await result.json().catch(()=>({}));
 if(result.ok)return data;
 const message=data.error||'Could not save. Check the connection and retry.';
 // A 4xx is final for that answer; anything else is worth retrying with the same event ID.
 throw result.status<500?new Rejected(message):new Error(message);
}
export function Mark({correct}:{correct:boolean}){return <span className="sheet-mark" data-correct={correct} role="img" aria-label={correct?'Correct':'Wrong'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={correct?'M5 12.5l4.5 4.5L19 7.5':'M7 7l10 10M17 7L7 17'}/></svg></span>;}
function KanjiBack({question,picked}:{question:SheetQuestion;picked:string}) {
 const {recall,correctChoiceId,meaning,study}=question,readings=study?.readings;
 const right=recall.choices.find(c=>c.id===correctChoiceId),chosen=recall.choices.find(c=>c.id===picked);
 return <section className="flip-face flip-back" data-testid="kanji-flashcard" aria-label="Kanji flashcard">
  <Mark correct={picked===correctChoiceId}/>
  <p className="japanese item-title" lang="ja">{question.card.prompt.text}</p>
  {picked!==correctChoiceId&&<p className="muted">You chose <span lang="ja">{chosen?.reading}</span> · {chosen?.meaning}</p>}
  <p data-field="meaning"><strong>English meaning</strong><br/>{meaning}</p>
  {right?.reading&&<p><strong>Answer reading</strong><br/><span lang="ja" className="japanese">{right.reading}</span></p>}
  {!!readings?.on.length&&<p><strong>Onyomi</strong><br/><span lang="ja" className="japanese">{readings.on.join('、')}</span></p>}
  <p><strong>Kunyomi</strong><br/>{readings?.kun.length?<span lang="ja" className="japanese">{readings.kun.join('、')}</span>:<span className="muted">No kunyomi recorded</span>}
   {readings?.kunSource==='kanjidic2'&&<> · <a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project">KANJIDIC2</a></>}</p>
  {!!study?.wordExamples?.length&&<><h3>Example words</h3><ul>{study.wordExamples.map(({word,reading,meaning})=><li key={word}><span lang="ja" className="japanese">{word}（{reading}）</span> · {meaning}</li>)}</ul></>}
 </section>;
}
// Each question owns its state, so answering one never re-renders the other 139.
const Question=memo(function Question({question,number,onAnswer}:{question:SheetQuestion;number:number;onAnswer:(question:SheetQuestion,choiceId:string)=>void}){
 const {card,recall,correctChoiceId}=question;
 const [choiceId,setChoiceId]=useState(''),[checked,setChecked]=useState(false);
 const kanji=card.objective==='kanji_meaning',correct=choiceId===correctChoiceId,{text,highlight,cue}=card.prompt;
 const front=<form onSubmit={e=>{e.preventDefault();if(!choiceId||checked)return;setChecked(true);onAnswer(question,choiceId);}}>
  {checked&&!kanji&&<Mark correct={correct}/>}
  <div className="review-cue"><p className="objective-label">{number}. {labels[card.objective]}{card.role==='again'&&<span className="again-tag">Again</span>}</p><h2 className="japanese item-title" lang="ja">{highlight?text.split(highlight).map((part,i)=><span key={i}>{i>0&&<mark>{highlight}</mark>}{part}</span>):text}</h2><p>{cue}</p></div>
  {question.repairSuggested&&<p className="notice">Five recent failed recalls: check this item&apos;s entry after answering.</p>}
  <fieldset className="recall-choices" disabled={checked}>
   <legend>Choose the correct answer</legend>
   {recall.choices.map((choice,index)=><label key={choice.id} data-choice-id={choice.id} data-result={checked&&!kanji?(choice.id===correctChoiceId?'correct':choice.id===choiceId?'wrong':undefined):undefined} className="choice"><input type="radio" name={`choice-${card.id}`} value={choice.id} checked={choiceId===choice.id} onChange={()=>setChoiceId(choice.id)} onKeyDown={e=>{const target=/^[1-4]$/.test(e.key)&&recall.choices[Number(e.key)-1];if(target){e.preventDefault();setChoiceId(target.id);}}}/><span className="choice-index" aria-hidden="true">{index+1}</span><span className="choice-text">{choice.reading&&<span lang="ja" className="japanese choice-reading">{choice.reading}</span>}{choice.meaning&&<span className="choice-meaning">{choice.meaning}</span>}</span></label>)}
  </fieldset>
  {!checked&&<button className="sheet-check" disabled={!choiceId}>Check</button>}
  {checked&&!kanji&&!correct&&<p><a href={`/${card.objective==='grammar_cloze'?'grammar':card.objective==='vocab_reading_meaning'?'vocabulary':'kanji'}/${card.itemId}`} target="_blank" rel="noopener">Open full entry</a></p>}
 </form>;
 return <li className="sheet-question" data-testid="question" data-objective={card.objective} data-result={checked?(correct?'correct':'wrong'):undefined}>
  {kanji?<div className="flip" data-flipped={checked}><div className="flip-face" inert={checked}>{front}</div>{checked&&<KanjiBack question={question} picked={choiceId}/>}</div>:front}
 </li>;
});

export function Review({initialStart}:{initialStart?:string}){
 const [sheet,setSheet]=useState<Sheet|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [answered,setAnswered]=useState(0),[missed,setMissed]=useState(0),[unsaved,setUnsaved]=useState(0),[stalled,setStalled]=useState(false),[activeMs,setActiveMs]=useState(0);
 const queue=useRef<ResponseInput[]>([]),sending=useRef(false);
 function show(next:Sheet|null){setSheet(next);setAnswered(0);setMissed(0);setActiveMs(next?.elapsedActiveMs||0);}
 useEffect(()=>{call<Sheet|null>().then(async saved=>{
  let next=saved;
  if(initialStart&&(!saved||saved.status==='paused'||!saved.questions.length))next=await call<Sheet>({action:'start'}).then(v=>v.empty?saved:v);
  show(next);
 }).catch(e=>setError(e.message)).finally(()=>setLoading(false));
 },[initialStart]);
 useEffect(()=>{
  if(!unsaved)return;
  const warn=(e:BeforeUnloadEvent)=>e.preventDefault();
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[unsaved]);
 // Answers save in the background, one at a time and in order; the learner never waits for them.
 const flush=useCallback(async()=>{
  if(sending.current)return;
  sending.current=true;setStalled(false);
  try{
   while(queue.current.length){
    try{setActiveMs((await call<{elapsedActiveMs:number}>({action:'answer',...queue.current[0]})).elapsedActiveMs);}
    catch(e){if(!(e instanceof Rejected))throw e;setError(`One answer was not saved: ${e.message}. That card stays due.`);}
    queue.current.shift();setUnsaved(queue.current.length);
   }
  }catch{setStalled(true);}finally{sending.current=false;}
 },[]);
 const sessionId=sheet?.sessionId;
 const onAnswer=useCallback((question:SheetQuestion,choiceId:string)=>{
  if(!sessionId)return;
  setAnswered(n=>n+1);
  // A missed card returns once; a second miss waits for its next due date.
  if(choiceId!==question.correctChoiceId&&question.card.role!=='again')setMissed(n=>n+1);
  queue.current.push({sessionId,cardId:question.card.id,stateVersion:question.card.stateVersion,clientEventId:crypto.randomUUID(),answer:{choiceId,choiceFingerprint:question.recall.fingerprint}});
  setUnsaved(queue.current.length);void flush();
 },[sessionId,flush]);
 async function work(action:()=>Promise<void>){setBusy(true);setError('');setMessage('');try{await action();}catch(e){setError(e instanceof Error?e.message:'Could not load the review. Retry.');}finally{setBusy(false);}}
 const start=(reviewMore=false)=>work(async()=>{const next=await call<Sheet>({action:'start',...(reviewMore?{reviewMore}:{})});if(next.empty){setMessage('Nothing else to review early.');return;}show(next);window.scrollTo(0,0);});
 const reload=()=>work(async()=>{show(await call<Sheet|null>());window.scrollTo(0,0);});
 if(loading)return <p role="status">Loading all questions…</p>;
 const paused=sheet?.status==='paused',questions=sheet&&!paused?sheet.questions:[];
 const finished=!!sheet&&!paused&&answered===questions.length;
 return <section className="review-panel" aria-label="Review session">
  {(!sheet||paused)&&<><p>{paused?'Your session and answers are saved.':'Your daily review brings newly studied items first, then the cards you are most likely to forget.'}</p><button disabled={busy} onClick={()=>start()}>{paused?'Resume reviews':'Start daily review'}</button></>}
  {!!questions.length&&<div className="sheet-bar"><progress max={questions.length} value={answered} aria-label="Answered questions"/><span>{answered} / {questions.length} answered</span><span className="muted" role="status">{stalled?'':unsaved?`Saving ${unsaved}…`:answered?'All saved':''}</span></div>}
  {stalled&&<div className="notice" role="alert">{unsaved} answer{unsaved===1?'':'s'} not saved yet. Keep this page open. <button className="secondary" onClick={()=>void flush()}>Retry saving</button></div>}
  {error&&<div className="notice" role="alert">{error} <button disabled={busy||!!unsaved} className="secondary" onClick={reload}>Reload questions</button></div>}
  <p role="status">{message}</p>
  {sheet&&!paused&&<details className="session-details"><summary>Daily limits and session</summary><p className="muted">{sheet.completed} of {sheet.total} saved before this page loaded · {sheet.deferred} deferred · {Math.floor(activeMs/60000)} active minutes / {sheet.timeBudgetMinutes} minute budget</p><p className="muted">Reviewed today: vocabulary {sheet.used.vocabulary}/{sheet.limits.vocabulary} · kanji {sheet.used.kanji}/{sheet.limits.kanji} · grammar {sheet.used.grammar}/{sheet.limits.grammar}</p>{!!sheet.contentGaps&&<p className="muted">{sheet.contentGaps} objectives need approved source evidence. They remain excluded.</p>}{!!sheet.optionGaps&&<p className="muted">{sheet.optionGaps} card{sheet.optionGaps===1?'':'s'} skipped: multiple-choice options could not be built from the current library.</p>}
   {!!questions.length&&<button className="secondary" disabled={busy||!!unsaved} onClick={()=>work(async()=>{await call({action:'stop',sessionId:sheet.sessionId});show(await call<Sheet|null>());})}>Stop and save</button>}</details>}
  <ol className="sheet">{questions.map((question,i)=><Question key={keyOf(question)} question={question} number={i+1} onAnswer={onAnswer}/>)}</ol>
  {finished&&(missed?<button disabled={busy||!!unsaved} onClick={reload}>Practise {missed} missed card{missed===1?'':'s'}</button>:<><p className="empty">This session is finished. Come back later for newly due cards, or review more cards early.</p><div className="review-actions"><button disabled={busy||!!unsaved} onClick={()=>start()}>Start daily review</button><button className="secondary" disabled={busy||!!unsaved} onClick={()=>start(true)}>Review more (20)</button></div></>)}
  <Dictionary/>
 </section>;
}
