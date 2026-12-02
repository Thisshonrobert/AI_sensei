import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import type { CatalogItem } from '@/lib/server/content/catalog';
import type { WaniKaniMnemonic } from '@/lib/server/content/wanikani-mnemonics';
import { KanjiMnemonicProse, KanjiRadicalCombination, MnemonicText, kanjiRadicals, storedMnemonicText } from './kanji-mnemonic';
import { summary, text } from './reference';

export function KanjiStudyLinks({ id, title, entries }: {
  id: string;
  title: string;
  entries: { word: string; item?: CatalogItem; reading?: string; meaning?: string; dictionary?: boolean }[];
}) {
  if (!entries.length) return null;
  return <section className="kanji-study-links" aria-labelledby={id}>
    <h2 id={id}>{title}</h2>
    <ul className="kanji-study-list">{entries.map(({ word, item, reading: storedReading, meaning, dictionary }) => {
      const reading = storedReading || item?.vocabulary?.reading || [text(item?.kanji?.onReadingsJson), text(item?.kanji?.kunReadingsJson)].filter(Boolean).join(' · ');
      const label = <>
        <span className="japanese" lang="ja">{word}</span>
        {reading && <span className="reading" lang="ja">{reading}</span>}
        {(item || meaning) && <span>{item ? summary(item, meaning) : meaning}</span>}
        {!item && <small className="muted">{dictionary ? 'JMdict' : reading ? 'Study reference' : 'Dictionary lookup'}</small>}
      </>;
      return <li key={item?.id ?? JSON.stringify([word, storedReading])}>{item ? <Link href={`/${item.kind}/${item.id}`}>{label}</Link>
        : <a href={`https://takoboto.jp/?q=${encodeURIComponent(word)}`} target="_blank" rel="noopener noreferrer">{label}</a>}</li>;
    })}</ul>
    {entries.some(entry => entry.dictionary) && <p className="muted"><a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project">JMdict © James William Breen and EDRDG</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>}
  </section>;
}

export function KanjiMnemonicSection({ reference, payloads, displayedMeanings }: {
  reference: WaniKaniMnemonic | null;
  payloads: Prisma.JsonObject[];
  displayedMeanings: string[];
}) {
  const radicals = payloads.map(kanjiRadicals).find(parts => parts.length > 0) ?? [];
  const localMnemonic = payloads.find(storedMnemonicText) ?? payloads.find(payload => text(payload.meaningMnemonicExcerpt));
  const mainMeaning = reference?.primaryMeaning || displayedMeanings[0];
  const highlights = { meanings: mainMeaning ? [mainMeaning] : [], radicals };
  return <section aria-labelledby="wanikani-mnemonics">
    <h2 id="wanikani-mnemonics">WaniKani mnemonics</h2>
    <div className="content-block">
      {radicals.length > 0 ? <KanjiRadicalCombination radicals={radicals}/> : <><h3>Radical combination</h3><p className="muted">Radical combination unavailable.</p></>}
      {reference?.meaning ? <><h3>Meaning mnemonic</h3><MnemonicText value={reference.meaning} {...highlights}/></>
        : localMnemonic ? <KanjiMnemonicProse payload={localMnemonic} {...highlights}/> : <p className="muted">Mnemonic not supplied.</p>}
      {reference?.meaningHint && <details><summary>Meaning hint</summary><MnemonicText value={reference.meaningHint} {...highlights}/></details>}
      {reference?.reading && <><h3>Reading mnemonic</h3><MnemonicText value={reference.reading} {...highlights}/></>}
      {reference?.readingHint && <details><summary>Reading hint</summary><MnemonicText value={reference.readingHint} {...highlights}/></details>}
      {reference && <a href={reference.url} target="_blank" rel="noopener noreferrer">Read the original on WaniKani</a>}
    </div>
  </section>;
}
