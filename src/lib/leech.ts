// Leeches: cards you keep forgetting. A card becomes a leech when its lapses (times forgotten
// after it was learned) reach the threshold, and is flagged again every half-threshold after that.

import type { Item, StoredCard } from './db';

/** Is this card a leech? `threshold` 0 turns leeches off. */
export function isLeech(card: StoredCard, threshold: number): boolean {
  return threshold > 0 && card.lapses >= threshold;
}

/**
 * Did this answer just make the card a leech (or flag it again)? True when the lapses went up to
 * the threshold, or to the threshold plus a multiple of half of it (6, 9, 12… for 6).
 */
export function becameLeech(before: StoredCard, after: StoredCard, threshold: number): boolean {
  if (threshold <= 0 || after.lapses <= before.lapses || after.lapses < threshold) return false;
  const every = Math.max(1, Math.ceil(threshold / 2));
  return (after.lapses - threshold) % every === 0;
}

export interface LeechWord {
  wordId: string;
  /** the word's leech cards, most lapses first */
  items: Item[];
  /** most lapses of any of its cards */
  lapses: number;
}

/** Words with at least one leech card (banned cards don't count), worst first. */
export function leechWords(items: Item[], threshold: number): LeechWord[] {
  const by = new Map<string, Item[]>();
  for (const i of items) {
    if (i.banned || !isLeech(i.card, threshold)) continue;
    const list = by.get(i.wordId);
    if (list) list.push(i);
    else by.set(i.wordId, [i]);
  }
  return [...by.entries()]
    .map(([wordId, list]) => {
      const sorted = list.sort((a, b) => b.card.lapses - a.card.lapses);
      return { wordId, items: sorted, lapses: sorted[0].card.lapses };
    })
    .sort((a, b) => b.lapses - a.lapses || a.wordId.localeCompare(b.wordId));
}
