import type { Prisma } from '@prisma/client';

const object = (v: Prisma.JsonValue): Prisma.JsonObject => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const text = (v: Prisma.JsonValue | undefined) => typeof v === 'string' ? v : '';
const strings = (v: Prisma.JsonValue | undefined) => Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];

export function kanjiRadicals(payload: Prisma.JsonObject) {
  return (Array.isArray(payload.radicalCombinations) ? payload.radicalCombinations : [])
    .map(object)
    .map(radical => ({ glyph: text(radical.glyph).trim(), name: text(radical.name).trim() }))
    .filter(radical => radical.glyph || radical.name);
}

type Radicals = ReturnType<typeof kanjiRadicals>;

export function KanjiRadicalCombination({ radicals }: { radicals: Radicals }) {
  return <><h3>Radical combination</h3><div className="radical-combination">{radicals.map((radical, i) => <span className="radical-component" key={i}>
    {i > 0 && <span className="radical-plus" aria-label="plus">+</span>}
    <span className={`radical-tile radical-tone-${i % 3}`}><span className="japanese radical-glyph" lang="ja">{radical.glyph}</span><span>{radical.name}</span></span>
  </span>)}</div></>;
}

const taggedWord = /<(radical|kanji|vocabulary|meaning|reading)>([\s\S]*?)<\/\1>/g;

export function MnemonicText({ value, meanings, radicals }: { value: string; meanings: string[]; radicals: Radicals }) {
  const tokens = [
    ...meanings.map(word => ({ word, className: 'meaning-highlight' })),
    ...radicals.map((radical, i) => ({ word: radical.name, className: `radical-tone-${i % 3}` })),
  ].filter(token => token.word);
  const escaped = tokens.map(token => token.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const words = escaped.length ? new RegExp(`(\\b(?:${escaped.join('|')})(?:s)?\\b)`, 'gi') : null;
  const tone = (part: string) => tokens.find(({ word }) => {
    const term = word.toLowerCase();
    return part.toLowerCase() === term || part.toLowerCase() === `${term}s`;
  })?.className;
  const plain = (part: string) => (words ? part.split(words) : [part]).map((word, i) => {
    const className = tone(word);
    return className ? <mark className={className} key={i}>{word}</mark> : word;
  });
  const tags = [...value.matchAll(taggedWord)];
  const last = tags.at(-1);
  return <p className="mnemonic">{tags.map((match, index) => {
    const previous = tags[index - 1];
    const start = previous ? previous.index + previous[0].length : 0;
    const before = plain(value.slice(start, match.index));
    const className = match[1] === 'radical' ? tone(match[2]) ?? 'radical-tone-0' : 'meaning-highlight';
    return <span key={match.index}>{before}<mark className={className}>{match[2]}</mark></span>;
  })}{plain(value.slice(last ? last.index + last[0].length : 0))}</p>;
}

// Completeness comes from a dedicated stored field, never from guessing how an excerpt ends.
export function storedMnemonicText(payload: Prisma.JsonObject) {
  return text(payload.meaningMnemonic) || text(payload.meaningMnemonicText) || text(payload.meaningMnemonicFull);
}

export function KanjiMnemonicProse({ payload, meanings, radicals }: { payload: Prisma.JsonObject; meanings: string[]; radicals: Radicals }) {
  const complete = storedMnemonicText(payload);
  const excerpt = text(payload.meaningMnemonicExcerpt);
  const mnemonic = complete || excerpt;
  return <><h3>{complete ? 'Meaning mnemonic' : 'Meaning mnemonic · excerpt'}</h3>
    {mnemonic ? <MnemonicText value={mnemonic} meanings={meanings} radicals={radicals}/> : <p className="muted">Mnemonic not supplied.</p>}
    {!complete && excerpt && <p className="muted">Only an excerpt is stored; the rest is unavailable locally.</p>}
    <p className="status">Learning mnemonic and component names, not historical etymology.</p>
    {(payload.kind === 'generatedKanjiMnemonic' || payload.meaningMnemonicOrigin === 'generated') && <p className="muted">Original generated memory aid.{text(payload.componentReferenceUrl).startsWith('https://www.wanikani.com/kanji/') && <> Components: <a href={text(payload.componentReferenceUrl)} target="_blank" rel="noopener noreferrer">WaniKani</a>.</>}</p>}
    {text(payload.meaningMnemonicUrl).startsWith('https://www.wanikani.com/kanji/') && <details><summary>Mnemonic attribution</summary><a href={text(payload.meaningMnemonicUrl)} target="_blank" rel="noopener noreferrer">Full mnemonic on WaniKani</a></details>}
  </>;
}

export function KanjiMnemonic({ payload, targetMeanings, showMnemonic = true, showRadicals = true }: {
  payload: Prisma.JsonObject; targetMeanings?: Prisma.JsonValue; showMnemonic?: boolean; showRadicals?: boolean;
}) {
  const radicals = kanjiRadicals(payload);
  const meanings = strings(targetMeanings || payload.selectedMeanings || payload.meanings);
  return <div data-wanikani-reference>
    {showRadicals && radicals.length > 0 && <KanjiRadicalCombination radicals={radicals}/>}
    {showMnemonic && <KanjiMnemonicProse payload={payload} meanings={meanings} radicals={radicals}/>}
    {Array.isArray(payload.combinations) && payload.combinations.length > 0 && <><h3>Word combinations</h3><ul>{payload.combinations.map((value, i) => {
      const word = object(value);
      return <li key={i}><span lang="ja">{text(word.term)}{text(word.reading) && `（${text(word.reading)}）`}</span>{text(word.meaning) && ` · ${text(word.meaning)}`}</li>;
    })}</ul></>}
  </div>;
}
