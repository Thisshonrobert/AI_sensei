export type ExamQuestion = {
  examId: string; sitting: string; number: number; section: number;
  question: string | null; passage: string | null; options: string[];
  answer: number; order: number[] | null; sourceNote: string | null;
};

// The sentence split around its blank, with the correct wording to put there after answering.
export function completed({ question, section, options, answer, order }: ExamQuestion) {
  if (!question || section === 9) return null;
  const blank = section === 8 ? /(?:＿＿|★)(?:\s*(?:＿＿|★)){3}/ : /（\s*）/;
  const [before, after] = question.split(blank);
  if (after === undefined) return null;
  return { before, filled: section === 8 && order ? order.map(n => options[n - 1]).join('') : options[answer - 1], after };
}
