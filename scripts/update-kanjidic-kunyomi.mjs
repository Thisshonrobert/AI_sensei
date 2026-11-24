import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const input = new URL('../private-data/dictionary-kanji/kanjidic2.xml.gz', import.meta.url);
const output = new URL('../src/lib/server/content/kanjidic-kunyomi.json', import.meta.url);
const xml = gunzipSync(await readFile(input)).toString('utf8');
const version = xml.match(/<database_version>([^<]+)<\/database_version>/)?.[1];
const readings = {};
for (const [, glyph, entry] of xml.matchAll(/<character>\s*<literal>([^<]+)<\/literal>([\s\S]*?)<\/character>/g)) {
 const kunyomi = [...new Set([...entry.matchAll(/<reading r_type="ja_kun">([^<]+)<\/reading>/g)].map(match => match[1]))];
 if (kunyomi.length) readings[glyph] = kunyomi;
}
if (!version || !Object.hasOwn(readings, '述')) throw new Error('Expected KANJIDIC2 XML with Japanese kun readings');
const metadata = {
 version,
 attribution: 'Adapted from KANJIDIC2 © James William Breen and the Electronic Dictionary Research and Development Group',
 source: 'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project',
 license: 'https://creativecommons.org/licenses/by-sa/4.0/',
 changes: 'Extracted ja_kun readings and removed duplicate readings.',
};
const rows = Object.entries(readings).map(([glyph, values]) => '  ' + JSON.stringify(glyph) + ': ' + JSON.stringify(values));
const header = JSON.stringify(metadata, null, 1).slice(0, -2);
await writeFile(output, header + ',\n "readings": {\n' + rows.join(',\n') + '\n }\n}\n');
