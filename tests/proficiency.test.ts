import { describe, expect, it } from 'vitest';
import type { Item, Review, StoredCard, Word } from '../src/lib/db';
import { applyReview, levelHistory, levelInput, levelOf, sampleTimes, type WordState } from '../src/lib/proficiency';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1, 12);

function run(grades: [number, 1 | 2 | 3 | 4][]): WordState | undefined {
  let st: WordState | undefined;
  for (const [day, g] of grades) st = applyReview(st, g, T0 + day * DAY);
  return st;
}

const card = (over: Partial<StoredCard> = {}): StoredCard => ({
  due: 0, stability: 1, difficulty: 5, elapsed_days: 0, scheduled_days: 0, learning_steps: 0, reps: 0, lapses: 0, state: 0, ...over,
});
const word = (id: string, over: Partial<Word> = {}): Word => ({ id, simp: id, pinyin: '', def: '', source: 'custom', createdAt: T0, ...over });
const item = (wordId: string, part: Item['part'], over: Partial<Item> = {}): Item => ({
  id: `${wordId}|${part}`, wordId, part, banned: 0, card: card(), dueAt: 0, createdAt: T0, ...over,
});
const rev = (wordId: string, part: Item['part'], day: number, grade: Review['grade']): Review => ({
  itemId: `${wordId}|${part}`, wordId, part, grade, ts: T0 + day * DAY, durationMs: 1000, prevCard: card(),
});

describe('proficiency levels', () => {
  it('a new word is not learned until remembered across a day', () => {
    expect(levelOf(undefined)).toBe('none');
    expect(levelOf(run([[0, 3]]))).toBe('none');
    expect(levelOf(run([[0, 3], [1, 3]]))).toBe('hard');
  });

  it('steady "Got it" grades make a word learned, then easy after months', () => {
    expect(levelOf(run([[0, 3], [1, 3], [4, 3]]))).toBe('learned');
    expect(levelOf(run([[0, 3], [1, 3], [4, 3], [14, 3], [45, 3]]))).toBe('learned');
    expect(levelOf(run([[0, 3], [1, 3], [4, 3], [14, 3], [45, 3], [120, 3]]))).toBe('easy');
  });

  it('"Too easy" grades make a word easy sooner', () => {
    expect(levelOf(run([[0, 4], [3, 4], [15, 4]]))).toBe('easy');
  });

  it('frequent forgetting makes a word very difficult', () => {
    expect(levelOf(run([[0, 3], [1, 3], [4, 3], [10, 1], [11, 2], [13, 1], [14, 2], [16, 1], [17, 2]]))).toBe('vhard');
  });

  it('several parts in one sitting count once for strength', () => {
    const one = run([[0, 3], [1, 3]])!;
    const many = run([[0, 3], [1, 3], [1.01, 3], [1.02, 3]])!;
    expect(many.strength).toBe(one.strength);
    // and several forgotten parts in one sitting cut it only once
    const f1 = run([[0, 3], [1, 3], [5, 1]])!;
    const f3 = run([[0, 3], [1, 3], [5, 1], [5.01, 1], [5.02, 1]])!;
    expect(f3.strength).toBe(f1.strength);
  });

  it('counts words per level over time, including words waiting in lists', () => {
    const input = levelInput({
      words: [word('a'), word('b'), word('c', { createdAt: T0 + 2 * DAY }), word('k', { introducedAt: 1 })],
      items: [item('a', 'write'), item('a', 'tone'), item('k', 'write', { card: card({ state: 2, stability: 20, reps: 1 }) }), item('x', 'write', { charOf: 'a' })],
      reviews: [rev('a', 'write', 0, 3), rev('a', 'tone', 0, 3), rev('a', 'write', 1, 3), rev('x', 'write', 1, 1)],
      pending: ['b', 'c'],
    });
    expect(input.words.map((w) => w.id).sort()).toEqual(['a', 'b', 'c', 'k']); // the character-only item is left out
    const h = levelHistory(input, [T0 - DAY, T0 + 0.5 * DAY, T0 + 1.5 * DAY, T0 + 3 * DAY]);
    expect(h[0]).toEqual({ none: 0, vhard: 0, hard: 0, learned: 0, easy: 0 });
    expect(h[1]).toEqual({ none: 2, vhard: 0, hard: 0, learned: 1, easy: 0 }); // a, b not learned; k imported as known
    expect(h[2]).toEqual({ none: 1, vhard: 0, hard: 1, learned: 1, easy: 0 });
    expect(h[3]).toEqual({ none: 2, vhard: 0, hard: 1, learned: 1, easy: 0 }); // c joined on day 2
  });

  it('samples each range ending now', () => {
    const now = T0;
    const w = sampleTimes('1w', now);
    expect(w[w.length - 1]).toBe(now);
    expect(w[0]).toBe(now - 7 * DAY);
    expect(sampleTimes('5y', now).length).toBeLessThan(300);
  });
});

it('gives each word its current level, matching the chart counts', async () => {
  const { wordLevels } = await import('../src/lib/proficiency');
  const D = 86_400_000;
  const input = {
    words: [
      { id: '好', since: 0 },
      { id: '都', since: 0 },
      { id: '新', since: 0 },
    ],
    reviews: [
      // 好: remembered across days, growing strength
      { wordId: '好', grade: 3 as const, ts: 0 },
      { wordId: '好', grade: 3 as const, ts: 1 * D },
      { wordId: '好', grade: 3 as const, ts: 4 * D },
      // 都: forgotten every time
      { wordId: '都', grade: 1 as const, ts: 0 },
      { wordId: '都', grade: 1 as const, ts: 1 * D },
    ],
  };
  const levels = wordLevels(input, 5 * D);
  expect(levels.get('好')).toBe('learned');
  expect(levels.get('都')).toBe('none');
  expect(levels.get('新')).toBe('none');
  const counts = levelHistory(input, [5 * D])[0];
  expect(counts.learned).toBe([...levels.values()].filter((l) => l === 'learned').length);
});
