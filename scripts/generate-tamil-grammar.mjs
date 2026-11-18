import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { localDatabaseUrl } from './canonical-import.mjs';
import { geminiFallbackRequest } from '../src/lib/server/generation/gemini.mjs';

// Simple spoken-Tamil explanations for every approved grammar point, requested by the learner on
// 18 November 2026. Drafts are cached in git-ignored private-data/ (resumable; re-run to continue after
// quota limits). --apply stores each as generated, AI-labelled Content(kind=explanation) linked to the
// grammar item; book fields are never changed. Run: node --env-file=.env scripts/generate-tamil-grammar.mjs
// [--limit N] [--apply] [--target neon] [--models a,b]
const arg = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const apply = process.argv.includes('--apply'), target = arg('--target') ?? 'local', limit = Number(arg('--limit') ?? Infinity);
const models = (arg('--models') ?? 'gemini-3.8-flash,gemini-3.5-flash').split(',');
const CACHE = 'private-data/generated/tamil-grammar.json', KIND = 'generatedTamilExplanation';
process.env.DATABASE_URL = await localDatabaseUrl(target === 'neon' ? 'POSTGRES_DATABASE_URL' : 'LOCAL_DATABASE_URL');
const db = new PrismaClient();
const str = v => typeof v === 'string' ? v.trim() : '';

const line = { type: 'object', properties: { tanglish: { type: 'string' }, tamil: { type: 'string' }, english: { type: 'string' } }, required: ['tanglish', 'tamil', 'english'] };
const schema = { type: 'object', required: ['meaning', 'equivalents', 'note', 'example'], properties: {
  meaning: line,
  equivalents: { type: 'array', minItems: 1, maxItems: 3, items: line },
  note: { type: 'string' },
  example: { type: 'object', properties: { japanese: { type: 'string' }, ...line.properties }, required: ['japanese', 'tanglish', 'tamil', 'english'] },
} };
const prompt = g => `You help a Tamil speaker learn JLPT N2 Japanese grammar. Explain the grammar point below in very simple, casual SPOKEN Tamil (how people really talk in Tamil Nadu, not formal written Tamil).

Style example for ～ことにはならない: meaning "…nu aagidathu" (…னு ஆகிடாது) = "it doesn't count as / doesn't mean…"; example "Padichadhu nu aagidathu" (படிச்சதுனு ஆகிடாது) = "That doesn't count as having studied."

Return JSON:
- meaning: one short line saying what the grammar means (tanglish = Tamil in English letters, tamil = Tamil script, english = plain English).
- equivalents: 1-3 natural spoken-Tamil phrase patterns that carry the same function, closest first, each with tanglish, tamil, english gloss.
- note: at most 2 short, simple English sentences on nuance, where it is used, or a common Tamil-speaker mistake.
- example: one Japanese sentence using the grammar with its Tamil and English meaning.${g.examples.length ? ' Use one of the book sentences below EXACTLY as the japanese field.' : ' Write a short natural N2-level sentence.'}
Do not invent rules not supported by the book explanation. Keep everything short.

Grammar: ${g.pattern}
Book explanation (Japanese): ${g.explanationJa || 'not supplied'}
English explanation: ${g.english || 'not supplied'}
Formation: ${g.formation || 'not supplied'}
${g.examples.length ? `Book sentences:\n${g.examples.map(s => `- ${s}`).join('\n')}` : ''}`;

const items = await db.item.findMany({ where: { kind: 'grammar', status: 'approved' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: {
  id: true, canonicalKey: true, grammar: { select: { pattern: true, explanationJa: true, explanationEn: true, formationRulesJson: true } },
  contentLinks: { where: { content: { status: 'approved', successor: null } }, select: { role: true, content: { select: { kind: true, origin: true, payloadJson: true } } } },
} });
const points = items.map(({ id, canonicalKey, grammar: g, contentLinks }) => {
  const contents = contentLinks.map(l => l.content);
  return { id, canonicalKey, pattern: g.pattern, explanationJa: str(g.explanationJa),
    english: str(g.explanationEn) || str(contents.find(c => c.payloadJson?.kind === 'generatedEnglishExplanation')?.payloadJson?.translation),
    formation: (Array.isArray(g.formationRulesJson) ? g.formationRulesJson : []).map(r => str(r?.sourceWording) || str(r?.label)).filter(Boolean).join(' / '),
    examples: contentLinks.filter(l => l.role === 'target' && l.content.kind === 'sentence' && l.content.origin === 'book').map(l => str(l.content.payloadJson?.japanese)).filter(Boolean).slice(0, 3),
    existing: contents.some(c => c.payloadJson?.kind === KIND) };
});

const cache = JSON.parse(await readFile(CACHE, 'utf8').catch(() => '{}'));
const save = async () => { await mkdir('private-data/generated', { recursive: true }); await writeFile(CACHE, JSON.stringify(cache, null, 1)); };
// --export N: write the missing points as N batch files so agents can draft them offline.
if (arg('--export')) {
  const todo = points.filter(p => !cache[p.canonicalKey]), n = Number(arg('--export')), size = Math.ceil(todo.length / n);
  await mkdir('private-data/generated', { recursive: true });
  for (let i = 0; i < n; i++) await writeFile(`private-data/generated/tamil-input-${i + 1}.json`, JSON.stringify(todo.slice(i * size, (i + 1) * size).map(g => ({ ...g, existing: undefined })), null, 1));
  console.log(`exported ${todo.length} points in ${n} files`); await db.$disconnect(); process.exit(0);
}
let generated = 0, failed = null;
for (const g of points.filter(p => !cache[p.canonicalKey]).slice(0, limit)) {
  try {
    const { model, output } = await geminiFallbackRequest({ models, key: process.env.GEMINI_API_KEY, prompt: prompt(g), schema, maxOutputTokens: 4000, timeoutMs: 150000 });
    cache[g.canonicalKey] = { ...output, pattern: g.pattern, model, generatedAt: new Date().toISOString(), exampleFromBook: g.examples.includes(str(output.example?.japanese)) };
    await save(); generated++;
    console.log(`${g.pattern} [${model}] ${output.meaning?.tanglish}`);
  } catch (e) { failed = `${g.pattern}: ${e.message}`; break; } // quota: stop, re-run later resumes from the cache
}

let created = 0;
if (apply) for (const g of points.filter(p => cache[p.canonicalKey] && !p.existing)) {
  const { provider = 'Gemini API', model, generatedAt, exampleFromBook, ...draft } = cache[g.canonicalKey];
  await db.content.create({ data: { id: randomUUID(), kind: 'explanation', origin: 'generated', status: 'approved', revision: 1,
    payloadJson: { kind: KIND, addedBy: 'AI', ...draft, exampleFromBook, provenance: { provider, model, generatedAt },
      acceptance: 'Explicit learner request on 18 November 2026 for simple spoken-Tamil grammar explanations', reviewBasis: 'user_requested_ai_generation_not_human_checked',
      acceptedLimitations: ['AI-generated Tamil study aid; not from the textbook and not checked by a teacher.'] },
    items: { create: { itemId: g.id, role: 'support' } } } });
  created++;
}
console.log(JSON.stringify({ target, apply, grammar: points.length, cached: Object.keys(cache).length, generated, created, failed }, null, 1));
await db.$disconnect();
