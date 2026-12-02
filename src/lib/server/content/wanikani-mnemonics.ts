import type { Prisma } from '@prisma/client';
import { z } from 'zod';

const origin = 'https://www.wanikani.com';
const api = 'https://api.wanikani.com/v2/';
const kanjiPath = (glyph: string) => `/kanji/${encodeURIComponent(glyph)}`;
const kanjiUrl = (glyph: string) => `${origin}${kanjiPath(glyph)}`;

// Primary glosses verified on the public kanji pages on 2026-12-02.
const savedPrimaryMeanings = new Map([
  ['幅', 'Width'],
  ['帽', 'Hat'],
]);

const subject = z.object({ object: z.literal('kanji'), data: z.object({
  characters: z.string(), slug: z.string(), hidden_at: z.null(), level: z.number().int().min(1).max(60),
  meanings: z.array(z.object({ meaning: z.string(), primary: z.boolean() })),
  meaning_mnemonic: z.string(), meaning_hint: z.string().nullish(),
  reading_mnemonic: z.string(), reading_hint: z.string().nullish(),
}) });
const collection = z.object({ data: z.array(z.unknown()) });
const account = z.object({ data: z.object({ subscription: z.object({ max_level_granted: z.union([z.literal(3), z.literal(60)]) }) }) });

export type WaniKaniMnemonic = { url: string; primaryMeaning?: string; meaning?: string; meaningHint?: string; reading?: string; readingHint?: string };

export const KANJI_REFERENCE_KINDS = ['dictionaryKanjiReference', 'generatedKanjiMnemonic'];

type StoredReference = { status: string; successor?: unknown; payloadJson: Prisma.JsonValue };
export function kanjiReferencePayloads(contents: readonly StoredReference[]) {
  return contents.flatMap(({ status, successor, payloadJson }) => {
    if (status !== 'approved' || successor || !payloadJson || typeof payloadJson !== 'object' || Array.isArray(payloadJson)) return [];
    return typeof payloadJson.kind === 'string' && KANJI_REFERENCE_KINDS.includes(payloadJson.kind) ? [payloadJson] : [];
  });
}

export function storedWaniKaniUrl(glyph: string, contents: readonly StoredReference[]) {
  for (const payload of kanjiReferencePayloads(contents)) {
    for (const value of [payload.meaningMnemonicUrl, payload.componentReferenceUrl]) {
      if (typeof value !== 'string') continue;
      try {
        const url = new URL(value);
        if (url.protocol === 'https:' && ['wanikani.com', 'www.wanikani.com'].includes(url.host)
          && decodeURIComponent(url.pathname) === `/kanji/${glyph}`) return kanjiUrl(glyph);
      } catch {
        // A malformed stored reference cannot establish an exact source match.
      }
    }
  }
}

// A stored reference is complete only when its own URL names the exact glyph and
// both the primary meaning and the meaning mnemonic are present.
export function storedWaniKaniReference(glyph: string, contents: readonly StoredReference[]): WaniKaniMnemonic | null {
  for (const payload of kanjiReferencePayloads(contents)) {
    if (payload.kind !== 'dictionaryKanjiReference') continue;
    const primaryMeaning = typeof payload.primaryMeaning === 'string' ? payload.primaryMeaning.trim() : '';
    const meaning = typeof payload.meaningMnemonic === 'string' ? payload.meaningMnemonic.trim() : '';
    if (!primaryMeaning || !meaning) continue;
    const value = typeof payload.meaningMnemonicUrl === 'string' ? payload.meaningMnemonicUrl : payload.componentReferenceUrl;
    if (typeof value !== 'string') continue;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || !['wanikani.com', 'www.wanikani.com'].includes(url.host)
        || decodeURIComponent(url.pathname) !== `/kanji/${glyph}`) continue;
    } catch {
      continue;
    }
    return {
      url: kanjiUrl(glyph),
      primaryMeaning,
      meaning,
      meaningHint: typeof payload.meaningHint === 'string' ? payload.meaningHint : '',
      reading: typeof payload.readingMnemonic === 'string' ? payload.readingMnemonic : '',
      readingHint: typeof payload.readingHint === 'string' ? payload.readingHint : '',
    };
  }
  return null;
}

// undefined is unavailable; null is a successful lookup with no matching kanji.
export async function loadWaniKaniMnemonic(glyph: string, token: string | undefined, request = fetch): Promise<WaniKaniMnemonic | null | undefined> {
  if (!token?.trim()) return undefined;
  const subjects = new URL('subjects', api);
  subjects.search = new URLSearchParams({ types: 'kanji', slugs: glyph, hidden: 'false' }).toString();
  const get = async (url: URL): Promise<unknown> => {
    try {
      const response = await request(url, {
        headers: { Authorization: `Bearer ${token.trim()}`, 'Wanikani-Revision': '20170710' },
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000),
      });
      if (response.ok) return await response.json();
    } catch {
      // Offline or unavailable. The caller can still show a previously verified source link.
    }
  };
  const [subjectResponse, userResponse] = await Promise.all([get(subjects), get(new URL('user', api))]);
  const results = collection.safeParse(subjectResponse);
  if (!results.success) return undefined;
  const match = results.data.data.map(value => subject.safeParse(value))
    .find(result => result.success && result.data.data.characters === glyph && result.data.data.slug === glyph);
  if (!match?.success) return null;
  const data = match.data.data;
  const url = kanjiUrl(glyph);
  const user = account.safeParse(userResponse);
  if (!user.success || data.level > user.data.data.subscription.max_level_granted) return { url };
  return {
    url, primaryMeaning: data.meanings.find(meaning => meaning.primary && meaning.meaning.trim())?.meaning,
    meaning: data.meaning_mnemonic, meaningHint: data.meaning_hint ?? '', reading: data.reading_mnemonic, readingHint: data.reading_hint ?? '',
  };
}

const htmlEntities: Record<string, string> = { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>' };
function decodePageText(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|apos|quot|lt|gt);/gi, (entity, code: string) => {
    if (code[0] !== '#') return htmlEntities[code.toLowerCase()] ?? entity;
    const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  }).trim();
}

// Only the public subject title is read here. Mnemonic text comes from the authorized API.
export async function loadWaniKaniPrimaryMeaning(glyph: string, request = fetch): Promise<WaniKaniMnemonic | null | undefined> {
  const url = kanjiUrl(glyph);
  try {
    const response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(3000), next: { revalidate: 86400 } } as RequestInit);
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) return undefined;
    const html = await response.text();
    const title = /<title>\s*WaniKani\s*\/\s*Kanji\s*\/\s*([^<]+)<\/title>/i.exec(html)?.[1];
    if (!title || decodePageText(title) !== glyph) return undefined;
    const heading = /<h1 class="page-header__title">\s*<span class="page-header__title-text">([^<]+)<\/span>/i.exec(html)?.[1];
    const primaryMeaning = heading && decodePageText(heading);
    return primaryMeaning ? { url, primaryMeaning } : undefined;
  } catch {
    return undefined;
  }
}

export async function loadWaniKaniReference(glyph: string, token: string | undefined, request = fetch) {
  const official = await loadWaniKaniMnemonic(glyph, token, request);
  if (official?.primaryMeaning) return official;
  const primaryMeaning = savedPrimaryMeanings.get(glyph);
  if (primaryMeaning) return { ...official, url: kanjiUrl(glyph), primaryMeaning };
  const publicReference = await loadWaniKaniPrimaryMeaning(glyph, request);
  if (publicReference && official) return { ...official, primaryMeaning: publicReference.primaryMeaning };
  return official ?? (publicReference === undefined ? official : publicReference);
}
