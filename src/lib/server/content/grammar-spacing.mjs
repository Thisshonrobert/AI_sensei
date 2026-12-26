import { readingTokens } from '../generation/analyzer.mjs';

const kana = value => value.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const opening = /^[「『（【“]$/u;

// Start a new phrase at an independent word. Keep inflections, particles,
// compound nouns and する verbs with their stems.
function startsPhrase(token, prev) {
  if (!prev || opening.test(prev.surface_form) || prev.pos === '接頭詞') return false;
  if (opening.test(token.surface_form)) return true;
  if (['助詞', '助動詞', '記号'].includes(token.pos) || token.pos_detail_1 === '接尾') return false;
  if (token.pos === '動詞' && token.pos_detail_1 === '非自立') return false;
  if (prev.pos_detail_1 === 'サ変接続' && token.basic_form === 'する') return false;
  if (prev.surface_form === 'に' && token.basic_form === '限る') return false;
  if (prev.pos === '名詞' && token.pos === '名詞' && prev.pos_detail_1 !== '代名詞') return false;
  return true;
}

// Only borrow boundaries from dictionary readings. Never replace the learner's
// stored kana. If two adjacent readings differ, keep the group together.
function alignPhrases(phrases, readings, reading) {
  if (!reading || /\s/u.test(reading)) return { japanese: phrases.join(' '), reading };
  const source = kana(reading);
  const groups = [], parts = [];
  let offset = 0, start = 0;
  for (let i = 0; i < readings.length - 1; i++) {
    const phrase = readings[i];
    let end = offset + phrase.length;
    if (!source.startsWith(phrase, offset)) {
      // Resume at an unambiguous later phrase, e.g. after a proper name.
      let next = i + 1;
      for (; next < readings.length; next++) {
        const anchor = readings[next];
        end = source.indexOf(anchor, offset + 1);
        if (end > offset && source.lastIndexOf(anchor) === end && anchor.length >= 2) break;
      }
      if (next === readings.length) break;
      i = next - 1;
    }
    if (end >= source.length) break;
    groups.push(phrases.slice(start, i + 1).join(''));
    start = i + 1;
    parts.push(reading.slice(offset, end));
    offset = end;
  }
  groups.push(phrases.slice(start).join(''));
  parts.push(reading.slice(offset));
  return { japanese: groups.join(' '), reading: parts.join(' ') };
}

export async function spaceExample(japanese, reading = '') {
  if (japanese.includes('\n')) {
    const lines = japanese.split('\n'), kanaLines = reading.split('\n');
    const paired = lines.length === kanaLines.length;
    const spaced = await Promise.all(lines.map((line, i) => spaceExample(line, paired ? kanaLines[i] : '')));
    return { japanese: spaced.map(s => s.japanese).join('\n'), reading: paired ? spaced.map(s => s.reading).join('\n') : reading };
  }
  if (!japanese || /\s/u.test(japanese)) return { japanese, reading };
  const tokens = await readingTokens(japanese).catch(() => []);
  if (tokens.map(t => t.surface_form).join('') !== japanese) return { japanese, reading };
  const phrases = [''], readings = [''];
  for (const [i, token] of tokens.entries()) {
    if (startsPhrase(token, tokens[i-1])) {
      phrases.push('');
      readings.push('');
    }
    phrases[phrases.length-1] += token.surface_form;
    readings[readings.length-1] += kana(token.reading || token.surface_form);
  }
  return alignPhrases(phrases, readings, reading);
}
