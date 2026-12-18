import { expect, it } from 'vitest';
import type { Item, Part } from '../src/lib/db';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import { dueOnDay } from '../src/lib/stats';

const H = 3_600_000;
const now = new Date(2026, 11, 18, 12).getTime(); // noon; the day starts at 4:00
const item = (wordId: string, part: Part, dueAt: number, extra: Partial<Item> = {}): Item => ({
  id: `${wordId}|${part}`,
  wordId,
  part,
  banned: 0,
  card: { due: dueAt, stability: 1, difficulty: 5, elapsed_days: 0, scheduled_days: 0, learning_steps: 0, reps: 1, lapses: 0, state: 2 },
  dueAt,
  createdAt: 0,
  ...extra,
});

it('lists the words due on a forecast day, grouping their cards', () => {
  const items = [
    item('都', 'tone', now - 48 * H), // overdue: counts as today
    item('都', 'write', now + 2 * H),
    item('认为', 'defn', now + 10 * H), // 22:00 today
    item('认为', 'write', now + 20 * H), // 8:00 tomorrow
    item('好', 'write', now + 30 * H, { banned: 1 }),
    item('为', 'write', now + 26 * H, { charOf: '认为' }),
  ];
  const s = { ...DEFAULT_SETTINGS, dayStartHour: 4 };
  expect(dueOnDay(items, s, 0, now).map((w) => [w.wordId, w.parts])).toEqual([
    ['都', ['write', 'tone']],
    ['认为', ['defn']],
  ]);
  const tomorrow = dueOnDay(items, s, 1, now);
  expect(tomorrow.map((w) => [w.wordId, w.parts, w.charOf])).toEqual([
    ['认为', ['write'], undefined],
    ['为', ['write'], '认为'],
  ]);
  // parts you don't study are left out, like in the graph
  expect(dueOnDay(items, { ...s, parts: { ...s.parts, write: false } }, 1, now)).toEqual([]);
});
