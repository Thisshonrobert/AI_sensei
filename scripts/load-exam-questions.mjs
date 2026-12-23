import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

// Loads the private past-paper grammar questions as draft Content linked to grammar items.
// Draft status and no answerVerified flag keep them out of recall, tests and lesson exercises.
// Content is append-only: a changed question becomes a superseding revision, an unchanged one is skipped.
// Dry run by default; --apply writes. Local database by default; --neon targets production.
// Prints counts only.
export function examRecords(rows) {
  const passages = new Map(rows.filter(r => r.passage).map(r => [r.id, r.passage]));
  return rows.filter(r => r.answer).map(q => {
    if (q.options.length !== 4 || !q.options[q.answer - 1]) throw new Error(`Invalid options: ${q.id}`);
    if (q.section === 9 ? !passages.has(q.passageId) : !q.question) throw new Error(`Missing text: ${q.id}`);
    if (q.section === 8 && [...q.order].sort().join() !== '1,2,3,4') throw new Error(`Invalid order: ${q.id}`);
    return {
      payload: {
        kind: 'pastExamQuestion', examId: q.id, sitting: q.sitting, number: q.number, section: q.section,
        question: q.question ?? null, passage: passages.get(q.passageId) ?? null, options: q.options,
        answer: q.answer, order: q.order ?? null, sourceNote: q.sourceNote ?? null,
      },
      // The point is in the correct answer (target), or only in a wrong option (mention).
      links: [
        ...q.tests.map(pattern => ({ pattern, role: 'target' })),
        ...q.wrongOptionPoints.filter(p => !q.tests.includes(p)).map(pattern => ({ pattern, role: 'mention' })),
      ],
    };
  });
}

export async function loadExamQuestions(db, rows, { apply = false } = {}) {
  const grammar = await db.grammar.findMany({ where: { item: { status: 'approved' } }, select: { itemId: true, pattern: true } });
  const ids = new Map(grammar.map(g => [g.pattern, g.itemId]));
  if (ids.size !== grammar.length) throw new Error('Grammar patterns are not unique');
  const current = new Map((await db.content.findMany({
    where: { kind: 'question', origin: 'user', successor: null, payloadJson: { path: ['kind'], equals: 'pastExamQuestion' } },
    include: { items: true },
  })).map(c => [c.payloadJson.examId, c]));
  const report = { apply, created: 0, revised: 0, unchanged: 0, links: 0, grammarPoints: 0 };
  const points = new Set(), writes = [];
  for (const { payload, links } of examRecords(rows)) {
    const items = links.map(({ pattern, role }) => {
      if (!ids.has(pattern)) throw new Error(`Unknown grammar point: ${pattern}`);
      return { itemId: ids.get(pattern), role };
    });
    const prior = current.get(payload.examId);
    if (!items.length && !prior) continue;
    items.forEach(i => points.add(i.itemId));
    report.links += items.length;
    const key = list => list.map(i => `${i.itemId}:${i.role}`).sort();
    if (prior && isDeepStrictEqual(prior.payloadJson, payload) && isDeepStrictEqual(key(prior.items), key(items))) { report.unchanged++; continue; }
    report[prior ? 'revised' : 'created']++;
    writes.push({ kind: 'question', origin: 'user', status: 'draft', payloadJson: payload,
      revision: prior ? prior.revision + 1 : 1, supersedesId: prior?.id, items: { create: items } });
  }
  report.grammarPoints = points.size;
  if (apply) await db.$transaction(async tx => { for (const data of writes) await tx.content.create({ data }); }, { timeout: 120000 });
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { PrismaClient } = await import('@prisma/client');
  const { localDatabaseUrl } = await import('./canonical-import.mjs');
  const { databaseConnection } = await import('./backup.mjs');
  const { validateTarget } = await import('./database-target.mjs');
  const neon = process.argv.includes('--neon');
  const raw = await localDatabaseUrl(neon ? 'POSTGRES_DATABASE_URL' : 'LOCAL_DATABASE_URL');
  const url = neon ? databaseConnection(raw).toString() : validateTarget('local', raw);
  const db = new PrismaClient({ datasourceUrl: url, errorFormat: 'minimal' });
  try {
    const rows = JSON.parse(await readFile('private-data/past-papers/past-grammar.json', 'utf8'));
    console.log(JSON.stringify(await loadExamQuestions(db, rows, { apply: process.argv.includes('--apply') })));
  } finally { await db.$disconnect(); }
}
