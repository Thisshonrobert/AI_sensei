export type ExamQuestion = {
  examId: string; sitting: string; number: number; section: number;
  question: string | null; passage: string | null; options: string[];
  answer: number; order: number[] | null; sourceNote: string | null;
  notes?: { meaning: string; reason: string }[];
};

// Only render a complete generated exercise, separately from past-paper copies.
export function generatedPractice(payload: unknown): ExamQuestion | undefined {
  const p = payload as Partial<ExamQuestion> & { kind?: string };
  if (p?.kind !== 'generatedGrammarPractice' || typeof p.examId !== 'string' ||
      typeof p.question !== 'string' || p.question.split(/（\s*）/).length !== 2 ||
      !Array.isArray(p.options) || p.options.length !== 4 || new Set(p.options).size !== 4 ||
      !p.options.every(o => typeof o === 'string' && o.trim()) ||
      !p.answer || !Number.isInteger(p.answer) || p.answer < 1 || p.answer > 4) return;
  const q: ExamQuestion = { examId:p.examId, sitting:'', number:1, section:7, question:p.question,
    passage:null, options:p.options, answer:p.answer, order:null, sourceNote:null };
  if (validNotes(p.notes, 4)) return { ...q, notes:p.notes };
}

function validNotes(notes: unknown, count: number): notes is NonNullable<ExamQuestion['notes']> {
  return Array.isArray(notes) && notes.length === count &&
    notes.every(n => typeof n?.meaning === 'string' && n.meaning.trim() && typeof n.reason === 'string' && n.reason.trim());
}

// The parent content ID selects the exact copy. Reject incomplete notes and stale keys.
export function optionNotes(question: ExamQuestion, revision: number, payload: unknown) {
  const p = payload as { examId?: string; revision?: number; answer?: number; notes?: ExamQuestion['notes'] } | null;
  if (!p || p.examId !== question.examId || p.revision !== revision || p.answer !== question.answer ||
      !validNotes(p.notes, question.options.length)) return;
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
