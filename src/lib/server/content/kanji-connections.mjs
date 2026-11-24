// Memory aids, not claims of historical etymology.
const connections = {
  '刺激|しげき': '刺 means “pierce” or “prick,” and 激 suggests something intense or arousing. Imagine something that pricks the senses and causes a strong reaction: a stimulus.',
  '記憶|きおく': '記 means “record,” and 憶 means “remember.” Think of a memory as something recorded and retained in your mind.',
  '準備|じゅんび': '準 suggests getting ready or meeting a standard, while 備 means “provide” or “equip.” Think of getting what you need ready in advance.',
  '経験|けいけん': '経 can mean “go through,” and 験 relates to testing or experience. Think of what you learn by going through events yourself.',
  '関係|かんけい': '関 suggests connection or involvement, and 係 means “be connected” or “concerned with.” Both point toward things being linked to one another.',
  '影響|えいきょう': '影 means “shadow,” and 響 means “echo.” A shadow or echo can reach beyond what caused it. Similarly, an influence is an effect one thing has on another: rain can cause a match to be canceled.',
  '発見|はっけん': '発 suggests bringing out or starting, and 見 means “see.” Think of discovery as bringing something into view.',
  '約束|やくそく': '約 can mean “agreement,” and 束 means “bind together.” A promise is an agreement that binds people to what they said they would do.',
  '説明|せつめい': '説 relates to explaining or stating an idea, and 明 means “clear” or “bright.” An explanation makes an idea clear.',
  '安心|あんしん': '安 means “peaceful” or “at ease,” and 心 means “heart” or “mind.” Together, they suggest a mind at ease.',
  '成長|せいちょう': '成 means “become” or “develop,” and 長 can mean “grow.” Together, they suggest developing and growing over time.',
};
export function kanjiConnection(word, reading) { return connections[`${word}|${reading}`] ?? null; }
export function connectionForItem(item, contents) {
  if (!item.vocabulary) return null;
  const matches=contents.filter(c=>c.kind==='explanation' && c.status==='draft' && c.origin==='generated' && !c.successor && c.payloadJson?.kind==='generatedKanjiConnection' && c.payloadJson.itemRevision===item.revision && c.payloadJson.word===item.vocabulary.writtenForm && c.payloadJson.reading===item.vocabulary.reading && typeof c.payloadJson.explanation==='string' && c.payloadJson.explanation.trim().length>0 && c.payloadJson.explanation.length<=1000);
  return matches.length===1 ? matches[0].payloadJson.explanation.trim() : null;
}
