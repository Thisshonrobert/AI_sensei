'use client';

import { useRef, useState } from 'react';
import type { Round } from '@/lib/contrast';

export function ContrastQuiz({ rounds, draft = false }: { rounds: Round[]; draft?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const [deck, setDeck] = useState(rounds);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState('');
  const current = deck[index];
  function start() {
    const shuffled = [...rounds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setDeck(shuffled);
    setChoice('');
    setIndex(0);
    dialog.current?.showModal();
  }
  if (!current) return null;
  return <>
    <button onClick={start}>{draft ? 'Practise 限' : 'Practise similar patterns'} · {rounds.length}</button>
    <dialog ref={dialog} className="contrast-quiz" aria-label="Confusable grammar practice">
      <div className="recall-bar">
        <span>Ungraded · {index+1} of {deck.length}</span>
        <button className="secondary" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <p>{draft ? 'AI draft · Choose the intended meaning.' : 'Restore the wording of the approved example.'}</p>
      <h2 ref={prompt} tabIndex={-1} className="japanese" lang="ja">{current.sentence}</h2>
      {current.cue && <p>{current.cue}</p>}
      <div className="contrast-options">{current.options.map(option =>
        <button key={option} lang="ja" disabled={!!choice} aria-pressed={choice === option}
          className={choice === option ? '' : 'secondary'} onClick={() => setChoice(option)}>{option}</button>
      )}</div>
      <div role="status">{choice && <>
        <strong>{choice === current.answer ? 'Matched' : 'Compare your choice'} · {draft ? 'Suggested' : 'Original'} form <span lang="ja">{current.answer}</span></strong>
        <p lang="ja">{current.sentence.replace('＿＿＿', current.answer)}</p>
        {current.difference && <p>{current.difference}</p>}
        {current.guidance && <>
          <p className="field-label">General guidance · approved explanations</p>
          {current.options.map(option => <p key={option}><strong lang="ja">{option}</strong> · {current.guidance?.[option]}</p>)}
        </>}
      </>}</div>
      {choice && (index+1 < deck.length ?
        <button onClick={() => {setIndex(index+1); setChoice(''); prompt.current?.focus();}}>Next question</button> :
        <button onClick={() => dialog.current?.close()}>Finish practice</button>)}
    </dialog>
  </>;
}
