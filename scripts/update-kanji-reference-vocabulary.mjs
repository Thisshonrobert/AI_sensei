import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { dictionaryCandidates, JMDICT_URL, parseJmdict } from '../src/lib/server/generation/dictionary.mjs';
import kanjidic from '../src/lib/server/content/kanjidic-kunyomi.json' with { type: 'json' };

const input = process.argv[2];
const response = input ? null : await fetch(JMDICT_URL, { signal: AbortSignal.timeout(120000) });
if (response && !response.ok) throw new Error('Official JMdict download failed');
const bytes = input ? await readFile(input) : Buffer.from(await response.arrayBuffer());
const xml = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: 180_000_000 }) : bytes).toString('utf8');
const edition = xml.match(/JMdict created: (\d{4}-\d{2}-\d{2})/)?.[1];
const root = xml.indexOf('<JMdict>');
if (!edition || root < 0) throw new Error('Unrecognized JMdict release');

const priority = /<(?:ke|re)_pri>(?:ichi1|news1|spec[12]|gai1)<\/(?:ke|re)_pri>/;
const frequency = body => Number(body.match(/_pri>nf(\d+)<\//)?.[1] ?? 99);
const retained = [...xml.matchAll(/<entry>[\s\S]*?<\/entry>/g)].filter(([entry]) => priority.test(entry));
if (retained.length < 10000) throw new Error('Incomplete JMdict release');
const entries = parseJmdict(xml.slice(0, root) + '<JMdict>\n' + retained.map(([entry]) => entry).join('\n') + '\n</JMdict>');
const byGlyph = new Map();

for (const [index, [raw]] of retained.entries()) {
  const entry = entries[index];
  for (const [, form] of raw.matchAll(/<k_ele>([\s\S]*?)<\/k_ele>/g)) {
    const word = form.match(/<keb>([^<]+)<\/keb>/)?.[1];
    if (!word || !priority.test(form) || /<ke_inf>&(?:iK|oK|rK|sK);<\/ke_inf>/.test(form)) continue;
    if ([...word].length > 8 || !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+$/u.test(word)) continue;
    const candidate = dictionaryCandidates([entry], word)[0];
    if (!candidate) continue;
    const preferred = [...raw.matchAll(/<r_ele>([\s\S]*?)<\/r_ele>/g)]
      .filter(([, reading]) => priority.test(reading))
      .map(([, reading]) => reading.match(/<reb>([^<]+)<\/reb>/)?.[1]);
    const readings = candidate.readings.length === 1 ? candidate.readings : candidate.readings.filter(reading => preferred.includes(reading));
    if (readings.length !== 1) continue;
    const [reading] = readings;
    const sense = candidate.senses.find(sense => sense.readings.includes(reading) && sense.meanings.length);
    if (!sense || sense.notes.some(note => /^(?:archaic|obsolete|historical term)$/.test(note))) continue;
    // Prioritize general usage over entries whose first gloss starts with a name.
    const row = { word, reading, meaning: sense.meanings.slice(0, 2).join(' · '), rank: frequency(form) + (/^[A-Z]/.test(sense.meanings[0]) ? 50 : 0) };
    for (const glyph of new Set(word)) {
      if (!Object.hasOwn(kanjidic.readings, glyph)) continue;
      const words = byGlyph.get(glyph) ?? [];
      words.push(row);
      byGlyph.set(glyph, words);
    }
  }
}

const rows = [...byGlyph].sort(([a], [b]) => a.localeCompare(b, 'ja')).map(([glyph, entries]) => {
  entries.sort((a, b) => a.rank - b.rank || a.word.length - b.word.length || a.word.localeCompare(b.word, 'ja') || a.reading.localeCompare(b.reading, 'ja'));
  const chosen = [...new Set(entries.map(row => row.word))].slice(0, 6);
  return [glyph, chosen.map(word => {
    const row = entries.find(entry => entry.word === word);
    return [row.word, row.reading, row.meaning];
  })];
});
const metadata = {
  edition,
  attribution: 'JMdict © James William Breen and the Electronic Dictionary Research and Development Group',
  source: JMDICT_URL,
  project: 'https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project',
  license: 'https://creativecommons.org/licenses/by-sa/4.0/',
  changes: 'Selected up to six common written forms per character with a dictionary reading and short English gloss.',
};
const output = JSON.stringify(metadata, null, 2).slice(0, -2) + ',\n  "words": {\n' +
  rows.map(([glyph, words]) => `    ${JSON.stringify(glyph)}: ${JSON.stringify(words)}`).join(',\n') + '\n  }\n}\n';
await writeFile(new URL('../src/lib/server/content/kanji-reference-vocabulary.json', import.meta.url), output);
console.log(`Built JMdict reference vocabulary for ${rows.length} kanji from edition ${edition}.`);
