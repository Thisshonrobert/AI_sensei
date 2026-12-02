import Link from 'next/link';
import type { CatalogItem } from '@/lib/server/content/catalog';
import type { WaniKaniMnemonic } from '@/lib/server/content/wanikani-mnemonics';
import { name, summary, text } from './reference';

export function KanjiStudyLinks({ id, title, entries }: {
  id: string;
  title: string;
  entries: { item: CatalogItem; meaning?: string }[];
}) {
  if (!entries.length) return null;
  return <section className="kanji-study-links" aria-labelledby={id}>
    <h2 id={id}>{title}</h2>
    <ul className="kanji-study-list">{entries.map(({ item, meaning }) => {
      const reading = item.vocabulary?.reading || [text(item.kanji?.onReadingsJson), text(item.kanji?.kunReadingsJson)].filter(Boolean).join(' · ');
      return <li key={item.id}><Link href={`/${item.kind}/${item.id}`}>
        <span className="japanese" lang="ja">{name(item)}</span>
        {reading && <span className="reading" lang="ja">{reading}</span>}
        <span>{summary(item, meaning)}</span>
      </Link></li>;
    })}</ul>
  </section>;
}

const mnemonicMarkup = /(<(?:radical|kanji|vocabulary|meaning|reading)>[\s\S]*?<\/(?:radical|kanji|vocabulary|meaning|reading)>)/g;
function MnemonicText({ value }: { value: string }) {
  const parts = value.split(mnemonicMarkup);
  return <p className="mnemonic">{parts.map((part, index) => {
    const marked = /^<(radical|kanji|vocabulary|meaning|reading)>([\s\S]*?)<\/\1>$/.exec(part);
    return marked ? <mark key={index} className={marked[1] === 'radical' ? 'radical-tone-0' : 'meaning-highlight'}>{marked[2]}</mark> : part;
  })}</p>;
}

export function OfficialKanjiMnemonic({ reference }: { reference: WaniKaniMnemonic }) {
  return <section aria-labelledby="wanikani-mnemonics">
    <h2 id="wanikani-mnemonics">WaniKani mnemonics</h2>
    <div className="content-block">
      {reference.meaning && <><h3>Meaning mnemonic</h3><MnemonicText value={reference.meaning}/></>}
      {reference.meaningHint && <details><summary>Meaning hint</summary><MnemonicText value={reference.meaningHint}/></details>}
      {reference.reading && <><h3>Reading mnemonic</h3><MnemonicText value={reference.reading}/></>}
      {reference.readingHint && <details><summary>Reading hint</summary><MnemonicText value={reference.readingHint}/></details>}
      <a href={reference.url} target="_blank" rel="noopener noreferrer">Read the original on WaniKani</a>
    </div>
  </section>;
}
