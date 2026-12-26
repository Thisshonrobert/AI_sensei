import { Fragment } from 'react';
import { grammarRanges } from '@/lib/grammar-highlight.mjs';

export function GrammarSentence({pattern, sentence}: {pattern: string; sentence: string}) {
  const ranges = grammarRanges(pattern, sentence);
  return <>
    <p className="japanese sentence grammar-example" lang="ja">
      {ranges.map(([start, end], i) => <Fragment key={start}>
        {sentence.slice(i ? ranges[i-1][1] : 0, start)}
        <mark>{sentence.slice(start,end)}</mark>
      </Fragment>)}
      {sentence.slice(ranges.at(-1)?.[1] ?? 0)}
    </p>
    {!ranges.length && <small className="muted">Pattern not found in this example. Check the wording.</small>}
  </>;
}
