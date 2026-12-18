import { expect, it } from 'vitest';
import { readingOrder, readingPool, readingWords } from '../src/lib/reading';
import type { SentenceRow } from '../src/lib/sentences';
import type { Level } from '../src/lib/proficiency';

const rows: SentenceRow[] = [
  ['我 认为 他 很 好 。', 'wo3 ren4wei2 ta1 hen3 hao3 。', 'I think he is good.'],
  ['我 不 认为 明天 会 下雨 。', 'wo3 bu4 ren4wei2 ming2tian1 hui4 xia4yu3 。', "I don't think it'll rain tomorrow."],
  ['他 很 好 。', 'ta1 hen3 hao3 。', 'He is well.'],
  ['好 好 好 。', 'hao3 hao3 hao3 。', 'Good good good.'],
];

it('only keeps Learned and Easy words', () => {
  const levels = new Map<string, Level>([
    ['我', 'easy'],
    ['认为', 'learned'],
    ['他', 'hard'],
    ['好', 'none'],
  ]);
  expect([...readingWords(levels)]).toEqual(['我', '认为']);
});

it('finds sentences made of known words, or with one new word when allowed', () => {
  const known = new Set(['我', '认为', '他', '很', '好', '不', '会']);
  expect(readingPool(rows, known).map((r) => r.id)).toEqual([0, 2]); // 好好好 uses one word only
  const loose = readingPool(rows, new Set([...known, '下雨']), 1);
  expect(loose.map((r) => r.id)).toEqual([0, 1, 2]);
  expect([...loose[1].unknown]).toEqual([3]); // 明天
  expect(readingPool(rows, known, 1).map((r) => r.id)).toEqual([0, 2]); // 明天 and 下雨: two new words
});

it('puts sentences seen recently last, oldest first', () => {
  const pool = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const order = readingOrder(pool, [3, 1], () => 0.5).map((x) => x.id);
  expect(order.slice(0, 2).sort()).toEqual([2, 4]);
  expect(order.slice(2)).toEqual([3, 1]);
});
