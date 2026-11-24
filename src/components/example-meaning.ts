import type { CatalogContent } from '@/lib/server/content/catalog';
import { object, text } from './reference';
import { exampleMeaningSupplement } from '@/lib/server/content/example-word-meanings.mjs';

// Enrichment stays separate from immutable book content and must be approved.
export function exampleMeaning(content:CatalogContent,references:CatalogContent[]) {
  const p=object(content.payloadJson);
  if(text(p.translation)||text(p.meanings)) return null;
  const japanese=text(p.japanese),reading=text(p.reading);
  return exampleMeaningSupplement(japanese,reading,references);
}
