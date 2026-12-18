import { expect, it } from 'vitest';
import type { Item, StoredCard } from '../src/lib/db';
import { becameLeech, isLeech, leechWords } from '../src/lib/leech';

const card = (lapses: number): StoredCard => ({
  due: 0, stability: 1, difficulty: 5, elapsed_days: 0, scheduled_days: 0, learning_steps: 0, reps: 10, lapses, state: 2,
});
const item = (wordId: string, part: Item['part'], lapses: number, banned: 0 | 1 = 0): Item => ({
  id: `${wordId}|${part}`, wordId, part, banned, card: card(lapses), dueAt: 0, createdAt: 0,
});

it('counts a card as a leech from the threshold on', () => {
  expect(isLeech(card(5), 6)).toBe(false);
  expect(isLeech(card(6), 6)).toBe(true);
  expect(isLeech(card(50), 0)).toBe(false); // turned off
});

it('flags a card when it reaches the threshold, then every half threshold', () => {
  const flagged = [];
  for (let l = 1; l <= 15; l++) if (becameLeech(card(l - 1), card(l), 6)) flagged.push(l);
  expect(flagged).toEqual([6, 9, 12, 15]);
  // only a new lapse flags it: a pass on a leech card doesn't
  expect(becameLeech(card(6), card(6), 6)).toBe(false);
  expect(becameLeech(card(5), card(6), 0)).toBe(false);
  // odd thresholds round the step up: 5 -> 5, 8, 11
  const odd = [];
  for (let l = 1; l <= 12; l++) if (becameLeech(card(l - 1), card(l), 5)) odd.push(l);
  expect(odd).toEqual([5, 8, 11]);
});

it('lists leech words worst first, ignoring banned cards', () => {
  const items = [
    item('都', 'write', 7),
    item('都', 'tone', 9),
    item('都', 'defn', 1),
    item('认为', 'write', 6),
    item('被', 'write', 12, 1),
    item('好', 'write', 2),
  ];
  const list = leechWords(items, 6);
  expect(list.map((w) => [w.wordId, w.lapses, w.items.map((i) => i.part)])).toEqual([
    ['都', 9, ['tone', 'write']],
    ['认为', 6, ['write']],
  ]);
});
