import type { GrammarComparison } from './server/content/study.mjs';

export type Round = {
  sentence: string;
  cue: string;
  answer: string;
  options: string[];
  difference: string;
  guidance?: Record<string, string>;
};

export const families = [
  ['に限り', 'に限らず', 'に限って', 'とは限らない'],
  ['に対して', 'に関して', 'について', 'にとって'],
  ['に応じて', 'に従って', 'につれて', 'に伴って'],
  ['に沿って', 'に基づいて', 'をもとに', 'を通じて'],
  ['にあたって', 'に際して', 'に先立って', 'にわたって'],
  ['わけではない', 'わけがない', 'わけにはいかない', 'ないわけにはいかない'],
  ['ものの', 'とはいえ', 'ながらも', 'にもかかわらず'],
  ['ばかりに', 'ばかりか', 'ばかりだ', 'ばかりでなく'],
  ['ことなく', 'ことに', 'ことから', 'ことだから'],
  ['かねる', 'かねない', '得る', '得ない'],
  ['からすると', 'からして', 'からには', 'からといって'],
  ['上で', '上に', '上は', '上では'],
  ['に違いない', 'に決まっている', 'にすぎない', 'にほかならない'],
];

type Entry = { form: string; guidance: string; examples: { japanese: string; translation: string }[] };
export function libraryRounds(forms: string[], entries: Entry[]): Round[] {
  const group = forms.flatMap(form => {
    const matches = entries.filter(entry => entry.form === form && entry.guidance);
    return matches.length === 1 ? matches : [];
  });
  if (group.length < 2) return [];
  const options = group.map(entry => entry.form);
  const guidance = Object.fromEntries(group.map(entry => [entry.form, entry.guidance]));
  return group.flatMap(({form, examples}) => examples.flatMap(({japanese, translation}) => {
    const parts = japanese.split(form);
    if (parts.length !== 2 || !parts.join('').trim() || options.some(other =>
      other !== form && (parts.some(part => part.includes(other)) ||
        (other.includes(form) && japanese.includes(other))))) return [];
    return [{sentence: parts.join('＿＿＿'), cue: translation, options, answer: form, guidance, difference: ''}];
  }));
}

// Restore the source wording only when the literal blank is unambiguous.
export function comparisonRounds(comparisons: GrammarComparison[]): Round[] {
  return comparisons.flatMap(({ patterns, difference }) => {
    const options = patterns.map(p => p.pattern.trim().replace(/^[～〜~]/u, '').trim());
    if (options.length !== 2 || new Set(options).size !== 2 ||
        options.some(option => !/^[ぁ-んァ-ヶ一-龯々]+$/u.test(option))) return [];
    return patterns.flatMap(({ example }, i) => {
      const answer = options[i];
      const parts = example.japanese.split(answer);
      if (parts.length !== 2 || !parts.join('').trim() || example.japanese.includes(options[1-i])) return [];
      return [{ sentence: parts.join('＿＿＿'), cue: example.translation, answer, options, difference }];
    });
  });
}

// Original, ungraded practice. Never imported into the approved content bank.
const options = ['に限り', 'に限らず', 'に限って', 'とは限らない'];
export const starter: Round[] = [
  {
    options, sentence: 'この講座は学生＿＿＿、社会人も受講できます。',
    cue: 'Students mattum illaama, working adults-um seralaam.',
    answer: 'に限らず',
    difference: '社会人も adds a second group. に限らず includes both groups. に限り would restrict admission to students.'
  },
  {
    options, sentence: '本日＿＿＿、入館料が半額になります。',
    cue: 'Formal notice · Innaikku mattum half price.',
    answer: 'に限り',
    difference: '本日に限り sets a formal time limit on the offer. に限らず would extend it beyond today. に限って can also restrict, but the notice calls for the formal wording.'
  },
  {
    options, sentence: '値段が高いからといって、品質がいい＿＿＿。',
    cue: 'Vilai adhigam-na quality nallaa irukkumnu solla mudiyadhu.',
    answer: 'とは限らない',
    difference: '品質がいい is a complete claim. とは限らない questions whether it always holds. The other choices here follow a noun and set or expand a scope.'
  },
  {
    options, sentence: 'どうして急いでいる時＿＿＿、バスが遅れるんだろう。',
    cue: 'Avasarama irukkura nerathula poi bus late aagudhe!',
    answer: 'に限って',
    difference: 'The speaker complains about unfortunate timing. に限って singles out just those occasions. に限り would sound like a formal restriction.'
  }
];
