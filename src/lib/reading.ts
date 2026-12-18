// Reading practice: sentences made of the words you know well (Learned and Easy levels).

import type { Level } from './proficiency';
import { toSentence, type Sentence, type SentenceRow } from './sentences';

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

/** Words that count as known for reading: Learned (green) or Easy (blue). */
export function readingWords(levels: Map<string, Level>): Set<string> {
  const out = new Set<string>();
  for (const [id, l] of levels) if (l === 'learned' || l === 'easy') out.add(id);
  return out;
}

export interface ReadingSentence {
  id: number; // index in the sentence data
  sentence: Sentence;
  /** tokens that aren't among your known words */
  unknown: Set<number>;
}

/**
 * Sentences you can read: every word in it is one you know, or at most `allowUnknown` aren't.
 * A sentence must use at least two different known words.
 */
export function readingPool(rows: SentenceRow[], known: Set<string>, allowUnknown = 0): ReadingSentence[] {
  const out: ReadingSentence[] = [];
  rows.forEach((r, id) => {
    const tokens = r[0].split(' ');
    const unknown = new Set<number>();
    const used = new Set<string>();
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (!HAN.test(t)) continue;
      if (known.has(t)) used.add(t);
      else {
        unknown.add(i);
        if (unknown.size > allowUnknown) return;
      }
    }
    if (used.size < 2) return;
    out.push({ id, sentence: toSentence(r), unknown });
  });
  return out;
}

/**
 * Order for a practice run: sentences not seen recently first, shuffled, so each run feels new
 * and repeats only come once the fresh ones run out. `seen` is most recent last.
 */
export function readingOrder<T extends { id: number }>(pool: T[], seen: number[], random = Math.random): T[] {
  const recent = new Map(seen.map((id, k) => [id, k]));
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const fresh = shuffled.filter((x) => !recent.has(x.id));
  const old = shuffled.filter((x) => recent.has(x.id)).sort((a, b) => recent.get(a.id)! - recent.get(b.id)!);
  return [...fresh, ...old];
}
