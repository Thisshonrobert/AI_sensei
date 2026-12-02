import type { Prisma } from '@prisma/client';
import { exampleGloss, exampleMeaningSupplement, exampleWordKey } from './example-word-meanings.mjs';
import referenceVocabulary from './kanji-reference-vocabulary.json' with { type: 'json' };

// Each line pairs its first glyph directly with the others. A pair is reciprocal,
// but two characters that both resemble a third do not become a pair.
const lookalikeGroups = `
普 喜善 | 幅 帽福副 | 帽 冒 | 福 副 | 未 末朱 | 末 朱 | 待 侍持時特詩 |
持 侍時特 | 時 詩 | 詩 侍 | 土 士 | 入 人 | 力 刀 | 大 太犬天夫夭 |
天 夫夭 | 千 干 | 午 牛 | 王 玉主 | 日 曰目白 | 白 百自 | 目 自 |
由 甲申田 | 甲 申 | 己 已巳 | 已 巳 | 内 肉 | 回 困固 | 国 因固 |
因 困 | 木 本 | 林 森 | 水 氷永 | 石 右 | 友 反 | 枝 技肢 |
反 坂阪板版販飯 | 坂 阪版販 | 版 販飯 | 行 術街衝 | 街 衛衝 | 園 遠 | 遠 還 |
連 運 | 運 軍 | 軍 揮 | 輝 揮 | 昼 書 | 書 画 | 会 合 |
今 令 | 命 令 | 全 金 | 半 羊 | 美 義 | 義 儀議犠 | 儀 議犠 |
議 犠 | 考 老 | 老 孝 | 青 清情晴 | 清 情晴精請 | 晴 情精請 | 精 情請 |
請 情 | 消 宵 | 賞 常堂党掌 | 常 堂党掌 | 堂 党掌 | 学 覚 | 栄 営 |
官 管館 | 客 格絡路洛 | 各 格絡路 | 格 絡路 | 宋 宗 | 院 完 | 是 提堤題 |
提 堤 | 貞 偵 | 負 貢 | 貝 見 | 見 負 | 児 兄 | 貴 遺遣 |
遺 遣 | 貸 貨 | 貨 資 | 盗 姿 | 賢 緊堅 | 緊 堅 | 監 覧艦鑑濫藍 |
鑑 艦濫 | 艦 濫 | 存 在 | 布 希 | 希 稀 | 活 括 | 託 宅 |
氏 民 | 抵 低底 | 低 底 | 眠 眼 | 根 眼限 | 銀 根眼限 | 恨 根限 |
艮 良 | 良 浪狼 | 浪 狼 | 郡 群 | 交 校効絞較 | 校 効絞較 | 効 絞較 |
核 該刻 | 喫 契潔 | 契 潔 | 藤 騰 | 勝 藤騰 | 謄 騰 | 糖 塘唐 |
唐 康 | 康 廉慶 | 庶 遮 | 度 渡 | 適 摘滴敵嫡 | 摘 滴敵嫡 | 滴 敵嫡 |
敵 嫡 | 謫 嫡 | 借 惜錯措 | 惜 錯措 | 措 錯 | 春 奏泰秦 | 奏 泰秦 |
泰 秦 | 半 判伴 | 判 伴刊 | 刊 刑 | 刑 形 | 列 例 | 到 致倒 |
止 正 | 平 年 | 和 知 | 積 績責 | 績 責債 | 責 債 | 済 斉剤 |
剤 斉 | 斉 斎 | 挙 誉拳 | 巻 圏 | 記 紀起 | 恵 専思 | 思 恩 |
恩 因 | 患 忠 | 悩 脳 | 忙 忘 | 忘 妄 | 流 琉硫統 | 琉 硫 |
統 銃 | 脱 説悦税鋭 | 説 悦税鋭 | 悦 税 | 鋭 税 | 免 兎勉晩 | 晩 挽 |
勉 挽 | 晶 品 | 操 燥躁 | 燥 躁 | 喉 候侯 | 候 侯 | 固 個 |
箇 個筒 | 可 司何河荷 | 何 河荷 | 河 荷 | 詞 飼司伺 | 飼 伺 | 伺 司 |
旨 指脂 | 指 脂 | 掲 謁渇喝褐 | 渇 謁喝褐 | 喝 謁褐 | 褐 謁 | 間 簡閑問聞 |
閑 閣 | 聞 問 | 開 閉 | 闇 暗 | 暗 音意 | 音 意 | 商 帝 |
帝 啼締諦 | 諦 締啼 | 童 鐘憧瞳量 | 鐘 憧瞳 | 憧 瞳 | 量 重 | 重 動働 |
動 働 | 吹 炊 | 欲 浴 | 浴 溶容 | 容 溶 | 沿 船 | 船 般搬 |
般 搬 | 泊 拍伯迫 | 伯 拍 | 迫 追 | 逃 眺挑桃 | 眺 挑桃 | 挑 桃 |
刺 棘制 | 策 柵 | 制 製 | 束 東 | 東 凍棟 | 凍 棟 | 頼 瀬 |
束 速 | 頂 項預 | 項 預 | 殿 段 | 医 匠 | 区 匹 | 酉 西 |
票 標漂 | 標 漂 | 栗 粟 | 酒 洒 | 酔 酢 | 酢 昨 | 昨 作 |
作 佐 | 任 住往 | 住 往 | 佳 往 | 誰 推准 | 推 准椎堆 | 椎 堆 |
准 準 | 雌 雄 | 簿 薄 | 薄 博 | 博 傅専 | 捕 補輔哺浦 | 補 輔哺浦 |
輔 舗 | 溝 購構講 | 購 構講 | 構 講 | 攻 政 | 券 巻拳 | 募 幕墓暮慕 |
幕 墓暮慕 | 墓 暮慕 | 暮 慕 | 模 摸膜漠 | 膜 摸漠 | 菜 採彩 | 採 彩 |
影 景彰 | 章 彰障 | 張 帳脹 | 脹 帳腸 | 腸 場暢陽湯 | 場 暢陽湯 | 揚 楊陽湯 |
楊 陽湯 | 陽 湯 | 雲 曇 | 輪 論倫 | 論 倫 | 輸 諭喩 | 諭 愉 |
偏 編遍篇 | 編 遍篇 | 遍 篇 | 節 即 | 既 即概慨 | 概 慨 | 約 的釣 |
的 釣 | 蔵 臓 | 織 識職 | 識 職 | 慮 虚虜 | 虚 虐 | 虐 虜 |
慮 膚 | 膚 虜 | 据 拠居 | 拠 処 | 経 軽怪径茎 | 軽 怪 | 便 使 |
更 史吏便 | 史 吏使 | 使 吏 | 争 浄 | 静 靖浄 | 狙 祖阻組 | 祖 阻組 |
組 阻 | 具 真 | 県 直 | 直 値植置 | 値 植置 | 植 置 | 置 署 |
署 著 | 暑 著署 | 煮 著 | 緒 諸 | 練 錬煉 | 錬 煉 | 緑 縁録 |
縁 録 | 線 泉 | 源 原 | 原 厚 | 享 亨 | 京 亮 | 涼 諒 |
余 徐除叙 | 徐 除叙 | 俊 駿峻竣 | 駿 峻竣 | 峻 竣 | 酸 俊 | 悔 海侮梅 |
海 侮梅 | 侮 梅 | 毎 母 | 漫 慢 | 胃 異 | 異 畳 | 翼 翌習 |
習 翌皆 | 皆 階楷 | 階 楷 | 陛 階 | 陣 陳 | 際 察 | 険 検験剣倹 |
検 験剣倹 | 験 剣倹 | 剣 倹 | 沢 択訳釈 | 択 訳釈 | 訳 釈 | 状 壮 |
壮 荘装 | 将 奨 | 奨 装漿醤 | 醤 漿 | 奉 棒俸捧 | 棒 俸捧 | 捧 俸 |
潜 替 | 替 賛 | 診 珍疹 | 珍 疹 | 粋 枠砕 | 枠 砕 | 詠 泳永 |
泳 永 | 被 披彼疲波 | 披 彼疲波 | 彼 疲波 | 疲 波 | 疾 症 | 病 疾症 |
症 証 | 証 征 | 役 投没 | 投 没 | 護 獲穫 | 獲 穫 | 狭 挟峡 |
挟 峡 | 弾 単 | 引 弔 | 弓 弔引 | 畑 畠 | 畜 蓄 | 弊 幣敝瞥 |
敝 幣 | 蔽 弊瞥 | 跳 躍 | 躍 曜濯 | 曜 濯耀 | 暖 緩援 | 緩 援 |
暦 歴 | 麓 鹿麗 | 機 幾磯 | 幾 磯 | 微 徴徹徽 | 徹 撤 | 徽 徴 |
謙 兼嫌鎌 | 兼 嫌 | 嫌 鎌廉 | 廉 鎌 | 仏 弘 | 弘 紘 | 善 喜 |
喜 嘉 | 壊 懐 | 壌 譲 | 醸 譲 | 譲 穣
`.trim().split(/\s*\|\s*/);

const lookalikes = new Map<string, Set<string>>();
for (const group of lookalikeGroups) {
  const [glyph, ...peers] = Array.from(group.replace(/\s/g, ''));
  for (const peer of peers) {
    if (glyph === peer) continue;
    for (const [from, to] of [[glyph, peer], [peer, glyph]]) {
      const matches = lookalikes.get(from) ?? new Set<string>();
      matches.add(to);
      lookalikes.set(from, matches);
    }
  }
}

export function visualLookalikes(glyph: string) {
  return [...(lookalikes.get(glyph) ?? [])];
}

type Word = { word: string; reading: string; meaning: string; dictionary?: boolean };
type CatalogWord = { writtenForm: string; reading: string; alternativeFormsJson: Prisma.JsonValue };
type Reference = { kind: string; status: string; successor?: unknown; payloadJson: Prisma.JsonValue };
const text = (value: Prisma.JsonValue | undefined) => typeof value === 'string' ? value.trim() : '';
const object = (value: Prisma.JsonValue) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const dictionaryWords: Record<string, string[][] | undefined> = referenceVocabulary.words;

export function vocabularyForms(vocabulary: CatalogWord) {
  const alternatives = Array.isArray(vocabulary.alternativeFormsJson) ? vocabulary.alternativeFormsJson.map(text).filter(Boolean) : [];
  return [vocabulary.writtenForm, ...alternatives];
}

export function kanjiReferenceVocabulary(glyph: string, contents: Reference[], payloads: Prisma.JsonObject[], vocabulary: CatalogWord[]) {
  const catalog = new Set(vocabulary.flatMap(row => vocabularyForms(row).map(word => exampleWordKey(word, row.reading))));
  const references = new Map<string, Word>();
  const add = (entry: Word) => {
    const { word, reading, meaning } = entry;
    if (!word.includes(glyph)) return;
    const key = exampleWordKey(word, reading);
    if (catalog.has(key)) return;
    const existing = references.get(key);
    if (!existing || (!existing.meaning && meaning)) references.set(key, entry);
  };
  for (const content of contents) {
    const payload = object(content.payloadJson);
    if (content.kind !== 'sentence' || content.status !== 'approved' || content.successor || payload.sourceWord !== true) continue;
    const word = text(payload.japanese), reading = text(payload.reading);
    const supplement = exampleMeaningSupplement(word, reading, contents);
    add({ word, reading, meaning: exampleGloss(payload.translation) || exampleGloss(payload.meanings)
      || exampleGloss(object(supplement?.payloadJson ?? null).selectedMeanings) });
  }
  for (const payload of payloads) {
    const combinations = Array.isArray(payload.combinations) ? payload.combinations : [];
    for (const value of combinations) {
      const entry = object(value);
      add({ word: text(entry.term), reading: text(entry.reading), meaning: exampleGloss(entry.meaning) });
    }
  }
  for (const [word, reading, meaning] of dictionaryWords[glyph] ?? []) add({ word, reading, meaning, dictionary: true });
  return [...references.values()];
}
