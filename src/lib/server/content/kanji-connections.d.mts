export function kanjiConnection(word: string, reading: string): string | null;
export function connectionForItem(item: { revision: number; vocabulary: { writtenForm: string; reading: string } | null }, contents: { kind: string; status: string; origin: string; successor?: unknown; payloadJson: unknown }[]): string | null;
