'use client';

import { useState } from 'react';
import { completed, type ExamQuestion } from '@/lib/exam';
import { Mark } from './review';

function Question({ question, generated = false }: { question: ExamQuestion; generated?: boolean }) {
  const [choice, setChoice] = useState(0), [checked, setChecked] = useState(false);
  const { examId, sitting, number, section, options, answer, sourceNote } = question;
  const full = completed(question);
  return <li className="sheet-question" data-testid="exam-question" data-result={checked ? (choice === answer ? 'correct' : 'wrong') : undefined}>
    <form onSubmit={e => { e.preventDefault(); if (choice) setChecked(true); }}>
      {checked && <Mark correct={choice === answer}/>}
      <p className="objective-label">{generated ? 'AI-generated · N2 practice' : `${sitting.replace('-', '年')}月 · 問題${section} · Question ${number}`}</p>
      {question.passage && <p className="japanese exam-text" lang="ja">{question.passage}</p>}
      {question.question && <p className="japanese exam-text" lang="ja">{question.question}</p>}
      <fieldset className="recall-choices" disabled={checked}>
        <legend>{section === 8 ? 'Choose the part that goes in ★' : section === 9 ? `Choose the wording for blank ${number}` : 'Choose the correct answer'}</legend>
        {options.map((option, i) => <label key={option} className="choice" data-result={checked ? (i + 1 === answer ? 'correct' : i + 1 === choice ? 'wrong' : undefined) : undefined}>
          <input type="radio" name={examId} value={i + 1} checked={choice === i + 1} onChange={() => setChoice(i + 1)}/>
          <span className="choice-index" aria-hidden="true">{i + 1}</span><span className="choice-text japanese" lang="ja">{option}</span>
        </label>)}
      </fieldset>
      {!checked && <button className="sheet-check" disabled={!choice}>Check</button>}
      <div role="status">{checked && <>
        <p>{choice === answer ? 'Correct.' : `Wrong. The answer is ${answer}.`}</p>
        {full && <p className="japanese exam-text" lang="ja">{full.before}<mark>{full.filled}</mark>{full.after}</p>}
        {question.notes && <section className="exam-notes" aria-label="Option explanations">
          <h3>{section === 8 ? 'How the pieces fit' : 'Why each option fits or doesn’t'}</h3>
          <small className="muted">AI study notes · unverified</small>
          <ol>{question.notes.map(({meaning,reason},i) => {
            const correct = i+1 === answer;
            return <li key={i} data-keyed={correct}>
              <strong lang="ja">{options[i]}</strong> · {meaning}
              <div>{correct && <b>{section === 8 ? '★ ' : 'Answer · '}</b>}
                {section === 8 && question.order && <b>Position {question.order.indexOf(i+1)+1} · </b>}{reason}</div>
            </li>;
          })}</ol>
        </section>}
        {sourceNote && <p className="muted">Note on this copy: {sourceNote}</p>}
      </>}</div>
    </form>
  </li>;
}

export function GeneratedPractice({question}: {question: ExamQuestion}) {
  return <section aria-label="AI-generated practice">
    <h2>AI-generated practice</h2>
    <p className="muted">Original JLPT N2-style question. Your answer here is not saved.</p>
    <ol className="sheet"><Question question={question} generated/></ol>
  </section>;
}

export function ExamQuestions({ tested, mentioned }: { tested: ExamQuestion[]; mentioned: ExamQuestion[] }) {
  if (!tested.length && !mentioned.length) return null;
  const list = (questions: ExamQuestion[]) => <ol className="sheet">{questions.map(q => <Question key={q.examId} question={q}/>)}</ol>;
  return <section aria-label="Real exam questions">
    <h2>Real exam questions</h2>
    <p className="muted">From past N2 papers. Draft: typed copies, not yet reviewed. Your answers here are not saved.</p>
    {tested.length > 0 && list(tested)}
    {mentioned.length > 0 && <><h3>This pattern in other options</h3>{list(mentioned)}</>}
  </section>;
}
