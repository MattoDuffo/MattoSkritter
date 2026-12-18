import { beforeAll, expect, it } from 'vitest';
import { highlightTokens, knownFrom, sentencesFor, sentenceText, setSentenceData, type SentenceRow } from '../src/lib/sentences';

const rows: SentenceRow[] = [
  ['这 被 认为 是 一 件 大事 。', 'zhe4 bei4 ren4wei2 shi4 yi1 jian4 da4shi4 。', 'This is considered to be a matter of great importance.'],
  ['我 不 认为 明天 会 下雨 。', 'wo3 bu4 ren4wei2 ming2tian1 hui4 xia4yu3 。', "I don't think it'll rain tomorrow."],
  ['我 认为 考试 破坏 教育 。', 'wo3 ren4wei2 kao3shi4 po4huai4 jiao4yu4 。', 'I think exams ruin education.'],
  ['我 认 不 出 他 。', 'wo3 ren4 bu4 chu1 ta1 。', "I can't recognise him."],
];

beforeAll(() => setSentenceData(rows, { 认为: [0, 1, 2], 认: [3, 0, 1, 2] }));

it('puts sentences made of words you know first', () => {
  const known = knownFrom(['我', '明天', '下雨', '会', '不']);
  const list = sentencesFor('认为', known, 3);
  expect(sentenceText(list[0])).toBe('我不认为明天会下雨。');
  // with nothing known: fewest other words first
  expect(sentencesFor('认为', knownFrom([]), 3).map(sentenceText)).toEqual(['我认为考试破坏教育。', '我不认为明天会下雨。', '这被认为是一件大事。']);
  // equally easy sentences keep the build order
  const all = knownFrom(['这', '被', '是', '一', '件', '大事', '我', '不', '明天', '会', '下雨', '考试', '破坏', '教育']);
  expect(sentencesFor('认为', all, 3).map(sentenceText)).toEqual(['这被认为是一件大事。', '我不认为明天会下雨。', '我认为考试破坏教育。']);
  expect(sentencesFor('不存在', known)).toEqual([]);
});

it('counts words written with known characters as known', () => {
  // 考试 / 破坏 / 教育 are not in the collection, but all their characters are
  const known = knownFrom(['考', '试', '破', '坏', '教', '育', '我']);
  expect(sentenceText(sentencesFor('认为', known, 1)[0])).toBe('我认为考试破坏教育。');
});

it('highlights the tokens that make up the word', () => {
  const s = sentencesFor('认为', knownFrom(['这', '被', '是', '一', '件', '大事']), 1)[0];
  expect(sentenceText(s)).toBe('这被认为是一件大事。');
  expect(highlightTokens(s, '认为')).toEqual([false, false, true, false, false, false, false, false]);
  // a single character inside a longer token highlights that token
  expect(highlightTokens(s, '为')).toEqual([false, false, true, false, false, false, false, false]);
  expect(highlightTokens(s, '学')).toEqual(s.tokens.map(() => false));
});
