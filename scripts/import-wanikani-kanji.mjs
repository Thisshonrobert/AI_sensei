import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { localDatabaseUrl } from './canonical-import.mjs';

// Replace the many dictionary senses on each kanji with the one primary meaning
// shown on its WaniKani page, and store that page's mnemonics as approved reference
// content. The input is a private capture; no network request runs here.

const args = process.argv.slice(2);
const option = name => {
  const index = args.indexOf(name);
  return index === -1 ? null : args[index + 1] ?? null;
};
const input = option('--input');
const dryRun = args.includes('--dry-run');
if (!input) throw new Error('Usage: import-wanikani-kanji.mjs --input <capture.json> [--dry-run]');

process.env.DATABASE_URL = process.env.DATABASE_URL ?? await localDatabaseUrl('DATABASE_URL');
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });

const SOURCE_TITLE = 'WaniKani · Tofugu LLC';
const SOURCE_URL = 'https://www.wanikani.com';
const CAPTURED_AT = '2026-12-02';
const MEANING_PATHS = ['meaning_en', 'meanings_en', 'meaning', 'meanings'];
const kanjiUrl = glyph => `${SOURCE_URL}/kanji/${encodeURIComponent(glyph)}`;

const rows = JSON.parse(await readFile(input, 'utf8'));
if (!Array.isArray(rows) || !rows.length) throw new Error('Capture must be a non-empty array');

const seen = new Set();
for (const [index, row] of rows.entries()) {
  if (typeof row?.glyph !== 'string' || [...row.glyph].length !== 1) throw new Error(`Row ${index}: one glyph is required`);
  if (seen.has(row.glyph)) throw new Error(`Row ${index}: duplicate glyph ${row.glyph}`);
  seen.add(row.glyph);
  if (typeof row.primary !== 'string' || !/^[\x20-\x7E]+$/.test(row.primary)) throw new Error(`Row ${index}: primary meaning must be printable English`);
  if (typeof row.meaningMnemonic !== 'string' || !row.meaningMnemonic.trim()) throw new Error(`Row ${index}: meaning mnemonic is required`);
}

const source = await db.source.findFirst({ where: { title: SOURCE_TITLE } })
  ?? (dryRun ? { id: 'dry-run-source' } : await db.source.create({
    data: {
      id: randomUUID(),
      title: SOURCE_TITLE,
      sourceType: 'dictionary',
      language: 'en',
      fileReference: SOURCE_URL,
      notes: `Primary meanings and mnemonics read from public kanji pages on ${CAPTURED_AT}.`,
    },
  }));

const databaseGlyphs = new Set((await db.kanji.findMany({ select: { glyph: true } })).map(row => row.glyph));
const notCovered = [...databaseGlyphs].filter(glyph => !seen.has(glyph));
const unmatched = rows.filter(row => !databaseGlyphs.has(row.glyph)).map(row => row.glyph);

const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
};
const same = (a, b) => stable(a) === stable(b);
const dedupe = values => {
  const map = new Map();
  for (const value of values) {
    if (!value || typeof value !== 'object') continue;
    const key = `${value.term ?? ''}\u0000${value.reading ?? ''}`;
    if (!map.has(key)) map.set(key, value);
  }
  return [...map.values()];
};

async function createRevision({ itemId, glyph, payload, revision, supersedesId, key }) {
  return db.$transaction(async tx => {
    const contentId = randomUUID();
    await tx.content.create({
      data: {
        id: contentId,
        kind: 'explanation',
        origin: 'user',
        status: 'approved',
        revision,
        supersedesId: supersedesId ?? null,
        payloadJson: payload,
      },
    });
    // The link must be inserted in the same transaction as its content revision.
    await tx.contentItem.create({ data: { contentId, itemId, role: 'support' } });
    await tx.sourceEntry.create({
      data: {
        id: randomUUID(),
        sourceId: source.id,
        // Evidence belongs to the content revision, never to both the item and the content.
        itemId: null,
        contentId,
        sourceRecordKey: `${key}-r${revision}`,
        revision: 1,
        originalPayloadJson: {
          url: payload.meaningMnemonicUrl ?? kanjiUrl(glyph),
          primaryMeaning: payload.primaryMeaning ?? payload.selectedMeanings?.[0] ?? null,
          capturedAt: CAPTURED_AT,
        },
        fieldPresenceJson: {
          primaryMeaning: 'supplied',
          meaningMnemonic: payload.meaningMnemonic ? 'supplied' : 'absent',
          meaningHint: payload.meaningHint ? 'supplied' : 'absent',
          readingMnemonic: payload.readingMnemonic ? 'supplied' : 'absent',
          readingHint: payload.readingHint ? 'supplied' : 'absent',
        },
        verificationStatus: 'verified',
        verifiedAt: new Date(),
      },
    });
    return contentId;
  });
}

const report = {
  input: rows.length,
  matched: 0,
  unmatched,
  notCovered,
  referenceCreated: 0,
  referenceUnchanged: 0,
  meaningCreated: 0,
  meaningUnchanged: 0,
  dryRun,
  failures: [],
};

for (const row of rows) {
  if (!databaseGlyphs.has(row.glyph)) continue;
  try {
    const kanji = await db.kanji.findUnique({ where: { glyph: row.glyph }, select: { itemId: true } });
    if (!kanji) continue;
    const itemId = kanji.itemId;
    const url = kanjiUrl(row.glyph);

    const current = await db.content.findMany({
      where: { status: 'approved', successor: null, kind: 'explanation', items: { some: { itemId } } },
      select: { id: true, revision: true, origin: true, payloadJson: true },
    });
    const references = current.filter(content => content.payloadJson?.kind === 'dictionaryKanjiReference');
    const meanings = current.filter(content => content.payloadJson?.kind === 'dictionaryFieldSupplement'
      && MEANING_PATHS.includes(content.payloadJson?.fieldPath));
    const existingReference = references.find(content => content.payloadJson?.sourceRecordKey === `wanikani/kanji/${row.glyph}/reference`);
    const existingMeaning = meanings.find(content => content.payloadJson?.addedBy === 'wanikani');

    const radicalCombinations = (Array.isArray(row.radicals) ? row.radicals : [])
      .filter(value => value && (value.glyph || value.name))
      .map(value => ({ glyph: String(value.glyph ?? ''), name: String(value.name ?? '') }));
    const combinations = dedupe(references.flatMap(content => Array.isArray(content.payloadJson?.combinations) ? content.payloadJson.combinations : []));

    const referencePayload = {
      kind: 'dictionaryKanjiReference',
      addedBy: 'wanikani',
      primaryMeaning: row.primary,
      selectedMeanings: [row.primary],
      radicalCombinations,
      meaningMnemonic: row.meaningMnemonic,
      meaningHint: row.meaningHint ?? '',
      readingMnemonic: row.readingMnemonic ?? '',
      readingHint: row.readingHint ?? '',
      meaningMnemonicUrl: url,
      componentReferenceUrl: url,
      sourceRecordKey: `wanikani/kanji/${row.glyph}/reference`,
      capturedAt: CAPTURED_AT,
      acceptance: `Primary meaning and mnemonics read from the public WaniKani kanji page on ${CAPTURED_AT}.`,
      reviewBasis: 'public_page_read',
      ...(combinations.length ? { combinations } : {}),
    };
    const meaningPayload = {
      kind: 'dictionaryFieldSupplement',
      addedBy: 'wanikani',
      fieldPath: 'meaning_en',
      selectedMeanings: [row.primary],
      translation: row.primary,
      sourceRecordKey: `wanikani/kanji/${row.glyph}/meaning`,
      capturedAt: CAPTURED_AT,
      acceptance: `Primary meaning read from the public WaniKani kanji page on ${CAPTURED_AT}.`,
      reviewBasis: 'public_page_read',
    };

    report.matched++;
    if (existingReference && same(existingReference.payloadJson, referencePayload)) {
      report.referenceUnchanged++;
    } else if (dryRun) {
      report.referenceCreated++;
    } else {
      const revision = existingReference?.origin === 'user' ? existingReference.revision + 1 : 1;
      await createRevision({
        itemId,
        glyph: row.glyph,
        payload: referencePayload,
        revision,
        supersedesId: revision > 1 ? existingReference.id : null,
        key: `wanikani/kanji/${row.glyph}/reference`,
      });
      report.referenceCreated++;
    }

    if (existingMeaning && same(existingMeaning.payloadJson, meaningPayload)) {
      report.meaningUnchanged++;
    } else if (dryRun) {
      report.meaningCreated++;
    } else {
      const revision = existingMeaning?.origin === 'user' ? existingMeaning.revision + 1 : 1;
      await createRevision({
        itemId,
        glyph: row.glyph,
        payload: meaningPayload,
        revision,
        supersedesId: revision > 1 ? existingMeaning.id : null,
        key: `wanikani/kanji/${row.glyph}/meaning`,
      });
      report.meaningCreated++;
    }
  } catch (error) {
    report.failures.push({ glyph: row.glyph, code: error.code ?? null, message: String(error.message).split('\n')[0].slice(0, 180) });
  }
}

console.log(JSON.stringify(report, null, 2));
if (report.failures.length) process.exitCode = 1;
await db.$disconnect();
