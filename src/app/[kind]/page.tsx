import { notFound } from 'next/navigation';
import Link from 'next/link';
import { listItems, listKanjiMeanings, listGrammarCues, studiedIds } from '@/lib/server/content/catalog';
import { LOCAL_USER_ID } from '@/lib/server/review/service.mjs';
import { parseKind, titles } from '@/lib/server/content/catalog-input';
import { ItemLink, Pagination, name } from '@/components/reference';
import { RecallMode, RecallRow } from '@/components/active-recall';

export default async function Catalog({params, searchParams}: {params: Promise<{kind: string}>; searchParams: Promise<{list?: string; page?: string; query?: string}>}) {
  const kind = parseKind((await params).kind);if (!kind) notFound();
  const result = await listItems(kind, await searchParams);
  const ids = result.items.map(item => item.id);
  const [meanings, studied] = await Promise.all([
    kind === 'grammar' ? listGrammarCues(ids) : listKanjiMeanings(result.items),
    studiedIds(LOCAL_USER_ID, ids),
  ]);
  const firstCard=(result.page-1)*50+1;
  const flashcardParams=new URLSearchParams({card:String(firstCard),...(result.context?{list:"context"}:{}),...(result.query?{query:result.query}:{})});
  return <><h1>{titles[kind]}</h1><div className="catalog-actions"><p className="muted">{result.count} entries</p>
    {kind==='vocabulary' && <nav aria-label="Vocabulary lists" className="flex gap-2">
      {['Core vocabulary','Kanji context words'].map((label,index)=>{
        const context=index===1;
        const params=new URLSearchParams(flashcardParams);
        params.delete('card');
        if(context) params.set('list','context'); else params.delete('list');
        return context===result.context ? <strong key={label} aria-current="page">{label}</strong> : <Link key={label} href={`/vocabulary?${params}`}>{label}</Link>;
      })}
    </nav>}
    {kind!=='grammar' ? <Link className="button-link" href={`/${kind}/flashcards?${flashcardParams}`}>Browse flashcards</Link> : <Link className="button-link" href="/grammar/exercises">Lesson exercises · ungraded</Link>}</div>
    <form className="search" method="get">{result.context && <input type="hidden" name="list" value="context"/>}<label htmlFor="query">Find an entry</label><div className="flex gap-2"><input id="query" name="query" maxLength={100} defaultValue={result.query} placeholder={kind === 'vocabulary' ? 'Japanese, reading or meaning' : 'Japanese pattern or character'} /><button>Search</button></div></form>
    {kind === 'grammar' && <Link className="button-link" href="/grammar/contrast">Confusable grammar practice</Link>}
    {result.items.length ? <RecallMode><ol className="entry-list" start={firstCard}>{result.items.map(item =>
      <li key={item.id} id={`item-${item.id}`}>
        <RecallRow title={name(item)}><ItemLink item={item} meaning={meanings.get(item.id)} studied={studied.has(item.id)} /></RecallRow>
      </li>)}</ol></RecallMode> : <p className="empty">No matching entries.</p>}
    <Pagination path={`/${kind}`} {...result} />
  </>;
}
