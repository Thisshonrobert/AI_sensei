export type ExamQuestion = {
  examId: string; sitting: string; number: number; section: number;
  question: string | null; passage: string | null; options: string[];
  answer: number; order: number[] | null; sourceNote: string | null;
  notes?: { meaning: string; reason: string }[];
};

// The parent content ID selects the exact copy. Reject incomplete notes and stale keys.
export function optionNotes(question: ExamQuestion, revision: number, payload: unknown) {
  const p = payload as { examId?: string; revision?: number; answer?: number; notes?: ExamQuestion['notes'] } | null;
  if (!p || p.examId !== question.examId || p.revision !== revision || p.answer !== question.answer ||
      !Array.isArray(p.notes) || p.notes.length !== question.options.length ||
      !p.notes.every(n => typeof n?.meaning === 'string' && n.meaning.trim() && typeof n.reason === 'string' && n.reason.trim())) return;
  return p.notes;
}

// The sentence split around its blank, with the correct wording to put there after answering.
export function completed({ question, section, options, answer, order }: ExamQuestion) {
  if (!question || section === 9) return null;
  const blank = section === 8 ? /(?:＿＿|★)(?:\s*(?:＿＿|★)){3}/ : /（\s*）/;
  const [before, after] = question.split(blank);
  if (after === undefined) return null;
  return { before, filled: section === 8 && order ? order.map(n => options[n - 1]).join('') : options[answer - 1], after };
}
