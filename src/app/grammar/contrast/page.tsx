import Link from 'next/link';
import { ContrastQuiz } from '@/components/contrast-quiz';
import { families, libraryRounds, starter } from '@/lib/contrast';
import { db } from '@/lib/server/db';
import { object, text } from '@/components/reference';

export default async function ContrastPractice() {
  const patterns = families.flat().flatMap(form => ['', '〜', '～', '~'].map(prefix => prefix + form));
  const rows = await db.grammar.findMany({
    where: { pattern: { in: patterns }, item: { status: 'approved' } },
    select: { pattern: true, explanationEn: true, explanationJa: true, item: { select: {
      contentLinks: { where: { content: { kind: 'sentence', status: 'approved', successor: null } },
        orderBy: { contentId: 'asc' }, take: 8, select: { content: { select: { payloadJson: true } } } }
    } } }
  });
  const entries = rows.map(row => ({
    form: row.pattern.replace(/^[〜～~]/u, ''),
    guidance: row.explanationEn || row.explanationJa || '',
    examples: row.item.contentLinks.map(({content}) => {
      const payload = object(content.payloadJson);
      return { japanese: text(payload.japanese), translation: text(payload.translation) };
    })
  }));
  const groups = families.map(forms => libraryRounds(forms, entries)).filter(rounds => rounds.length);
  return <>
    <Link className="back" href="/grammar">← Grammar</Link>
    <h1>Confusable grammar practice</h1>
    <p>Choose a form, then compare the meaning. Practice leaves daily recall and FSRS unchanged.</p>
    {groups.length > 0 && <section>
      <h2>From your approved examples</h2>
      <p>Restore the original wording. Other forms may be possible in a different context.</p>
      {groups.map(rounds => <div className="recall-bar" key={rounds[0].options[0]}>
        <span className="japanese" lang="ja">{rounds[0].options.join(' · ')}</span>
        <ContrastQuiz rounds={rounds}/>
      </div>)}
    </section>}
    <section>
      <h2>Tanglish starter · 限</h2>
      <p>Japanese sentences with Tanglish cues · AI drafts, ungraded</p>
      <ContrastQuiz rounds={starter} draft/>
    </section>
    <p className="muted">For approved examples, open a grammar entry with a comparison and choose “Practise similar patterns” when available.</p>
  </>;
}
