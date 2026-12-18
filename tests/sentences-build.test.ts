import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeAll, expect, it } from 'vitest';
// @ts-expect-error plain JS build helper
import { isTraditional, keepSentence, makeLexicon, segment, toSimplified, tokenPinyin } from '../scripts/sentences-lib.mjs';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let lex: any;
beforeAll(() => {
  const cedict = JSON.parse(readFileSync('node_modules/cedict-json/cedict.json', 'utf8'));
  lex = makeLexicon(cedict, readFileSync('data/jieba/dict.txt.small', 'utf8'));
});

it('converts Traditional sentences to Simplified and leaves Simplified ones alone', () => {
  expect(isTraditional('我們試試看！', lex)).toBe(true);
  expect(toSimplified('我們試試看！', lex)).toBe('我们试试看！');
  expect(toSimplified('這個問題很難。', lex)).toBe('这个问题很难。');
  // 著 is also a Simplified character (著名): a Simplified sentence is never touched
  expect(toSimplified('他是著名的作家。', lex)).toBe('他是著名的作家。');
});

it('keeps short, all-Chinese sentences only', () => {
  expect(keepSentence('我该去睡觉了。')).toBe(true);
  expect(keepSentence('好！')).toBe(false); // too short
  expect(keepSentence('我有3个苹果。')).toBe(false); // digits
  expect(keepSentence('我喜欢iPhone。')).toBe(false); // Latin letters
  expect(keepSentence('我'.repeat(31))).toBe(false); // too long
});

it('splits sentences into likely words', () => {
  expect(segment('他从银行得到了贷款。', lex)).toEqual(['他', '从', '银行', '得到', '了', '贷款', '。']);
  expect(segment('我在旅行中用了地图。', lex)).toEqual(['我', '在', '旅行', '中', '用', '了', '地图', '。']);
  expect(segment('我认为考试破坏教育。', lex)).toEqual(['我', '认为', '考试', '破坏', '教育', '。']);
});

it('reads words from the dictionary and single characters in context', () => {
  const { pinyin } = require('pinyin-pro');
  const read = (text: string) => {
    const tokens = segment(text, lex);
    return tokenPinyin(tokens, lex, pinyin(text, { type: 'array', toneType: 'num', toneSandhi: false })).join(' ');
  };
  expect(read('你长得很高。')).toBe('ni3 zhang3 de5 hen3 gao1 。');
  expect(read('我们一起去银行吧。')).toBe('wo3men5 yi1qi3 qu4 yin2hang2 ba5 。');
  expect(read('船和火车哪个跑得快？')).toContain('pao3 de5 kuai4');
  expect(read('你得在这里换车。')).toContain('ni3 dei3');
  expect(read('他得了第一名。')).toContain('ta1 de2 le5');
});
