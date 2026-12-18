import { db, type Item, type Review, type Word } from './db';

/**
 * How well each word is known, worked out from its whole review history (all parts of the word
 * together), not just from the last button pressed.
 *
 * Each word carries two numbers, updated review by review:
 * - strength: roughly how many days you can go without forgetting it. The first review sets it
 *   from the grade; a successful review after a break of at least half a day multiplies it
 *   (more for a better grade, and never less than the break you just survived); "Forgot" cuts it
 *   to a quarter (once per sitting, however many parts you forget).
 * - ease: a running average of the grades (Forgot 0, So-so 0.45, Got it 0.8, Too easy 1), where
 *   recent reviews count most.
 *
 * Levels:
 * - not learned: never studied, or never yet remembered across a day (strength never reached 2 days)
 * - very difficult: ease under 0.4 (forgotten more often than not)
 * - difficult: ease under 0.62, or strength under 7 days
 * - learned: the rest, until it becomes easy
 * - easy: strength of 30+ days with mostly "Too easy", or 90+ days with mostly "Got it"
 */
export type Level = 'none' | 'vhard' | 'hard' | 'learned' | 'easy';
export const LEVELS: Level[] = ['none', 'vhard', 'hard', 'learned', 'easy'];
export const LEVEL_LABEL: Record<Level, string> = {
  none: 'Not learned',
  vhard: 'Very difficult',
  hard: 'Difficult',
  learned: 'Learned',
  easy: 'Easy',
};

const DAY = 86_400_000;
const SITTING = DAY / 2;
const GRADE_EASE = { 1: 0, 2: 0.45, 3: 0.8, 4: 1 } as const;
const FIRST_STRENGTH = { 1: 0, 2: 0.3, 3: 0.6, 4: 4 } as const;
const GROWTH = { 2: 1.2, 3: 2.5, 4: 4 } as const;
const EASE_WEIGHT = 0.3;

export interface WordState {
  strength: number; // days
  peak: number; // highest strength reached
  ease: number; // 0..1
  reviews: number;
  lastTs: number; // last review (or start) time
  lastCut: number; // time of the last "Forgot" cut
}

export function startState(ts: number, strength = 0, ease = 0.5): WordState {
  return { strength, peak: strength, ease, reviews: 0, lastTs: ts, lastCut: -Infinity };
}

export function applyReview(st: WordState | undefined, grade: 1 | 2 | 3 | 4, ts: number): WordState {
  if (!st || (st.reviews === 0 && st.strength === 0)) {
    return { strength: FIRST_STRENGTH[grade], peak: FIRST_STRENGTH[grade], ease: GRADE_EASE[grade], reviews: 1, lastTs: ts, lastCut: grade === 1 ? ts : -Infinity };
  }
  const gapDays = (ts - st.lastTs) / DAY;
  const out: WordState = {
    ...st,
    ease: st.reviews === 0 ? GRADE_EASE[grade] : st.ease + EASE_WEIGHT * (GRADE_EASE[grade] - st.ease),
    reviews: st.reviews + 1,
  };
  if (grade === 1) {
    if (ts - st.lastCut >= SITTING) {
      out.strength = st.strength * 0.25;
      out.lastCut = ts;
    }
  } else if (ts - st.lastTs >= SITTING) {
    out.strength = Math.max(st.strength, gapDays, 0.5) * GROWTH[grade];
  }
  out.peak = Math.max(st.peak, out.strength);
  // a later part in the same sitting doesn't restart the clock that measures the break
  if (ts - st.lastTs >= SITTING || st.reviews === 0) out.lastTs = ts;
  return out;
}

export function levelOf(st: WordState | undefined): Level {
  if (!st || st.peak < 2) return 'none';
  if (st.ease < 0.4) return 'vhard';
  if (st.ease < 0.62 || st.strength < 7) return 'hard';
  if ((st.strength >= 30 && st.ease >= 0.88) || (st.strength >= 90 && st.ease >= 0.75)) return 'easy';
  return 'learned';
}

export interface LevelInput {
  /** words that count, with the time they joined the collection and, for imported studied words, a starting state */
  words: { id: string; since: number; seed?: { ts: number; strength: number } }[];
  reviews: Pick<Review, 'wordId' | 'grade' | 'ts'>[];
}

export type LevelCounts = Record<Level, number>;

/** Count of words at each level at each of the given times (ascending). */
export function levelHistory(input: LevelInput, times: number[]): LevelCounts[] {
  return replay(input, times).counts;
}

/** Each word's level now (or at `at`): the same levels the progress chart counts. */
export function wordLevels(input: LevelInput, at = Date.now()): Map<string, Level> {
  return replay(input, [at]).level;
}

function replay(input: LevelInput, times: number[]): { counts: LevelCounts[]; level: Map<string, Level> } {
  type Ev = { ts: number; kind: 0 | 1 | 2; wordId: string; grade?: 1 | 2 | 3 | 4; strength?: number };
  const evs: Ev[] = [];
  const counted = new Set<string>();
  for (const w of input.words) {
    counted.add(w.id);
    evs.push({ ts: w.since, kind: 0, wordId: w.id });
    if (w.seed) evs.push({ ts: Math.max(w.since, w.seed.ts), kind: 1, wordId: w.id, strength: w.seed.strength });
  }
  for (const r of input.reviews) if (counted.has(r.wordId)) evs.push({ ts: r.ts, kind: 2, wordId: r.wordId, grade: r.grade });
  evs.sort((a, b) => a.ts - b.ts || a.kind - b.kind);

  const state = new Map<string, WordState>();
  const level = new Map<string, Level>();
  const counts: LevelCounts = { none: 0, vhard: 0, hard: 0, learned: 0, easy: 0 };
  const set = (id: string, l: Level) => {
    const prev = level.get(id);
    if (prev) counts[prev]--;
    counts[l]++;
    level.set(id, l);
  };
  const out: LevelCounts[] = [];
  let e = 0;
  for (const t of times) {
    for (; e < evs.length && evs[e].ts <= t; e++) {
      const ev = evs[e];
      if (ev.kind === 0) {
        if (!level.has(ev.wordId)) set(ev.wordId, 'none');
        continue;
      }
      if (!level.has(ev.wordId)) set(ev.wordId, 'none');
      const st =
        ev.kind === 1 ? { ...startState(ev.ts, ev.strength!, 0.8), reviews: 1 } : applyReview(state.get(ev.wordId), ev.grade!, ev.ts);
      state.set(ev.wordId, st);
      set(ev.wordId, levelOf(st));
    }
    out.push({ ...counts });
  }
  return { counts: out, level };
}

/**
 * The words that count: every word studied for itself (not only as a character inside another
 * word) and every word waiting in an active list, banned words left out.
 */
export function levelInput(data: { words: Word[]; items: Item[]; reviews: Review[]; pending: string[] }): LevelInput {
  const own = new Map<string, Item[]>();
  for (const i of data.items) {
    if (i.charOf) continue;
    const a = own.get(i.wordId);
    if (a) a.push(i);
    else own.set(i.wordId, [i]);
  }
  const ownIds = new Set(data.items.filter((i) => !i.charOf).map((i) => i.id));
  const allIds = new Set(data.items.map((i) => i.id));
  // reviews of the word's own items (and of items since deleted), not of it as a character elsewhere
  const reviews = data.reviews.filter((r) => ownIds.has(r.itemId) || (!allIds.has(r.itemId) && own.has(r.wordId)));
  const firstReview = new Map<string, Review>();
  for (const r of reviews) {
    const f = firstReview.get(r.wordId);
    if (!f || r.ts < f.ts) firstReview.set(r.wordId, r);
  }
  const wordById = new Map(data.words.map((w) => [w.id, w]));
  const out: LevelInput['words'] = [];
  for (const [id, items] of own) {
    if (items.every((i) => i.banned)) continue;
    const w = wordById.get(id);
    const created = Math.min(...items.map((i) => i.createdAt));
    const since = Math.min(w?.createdAt ?? created, created);
    // imported as already known: no review history, so start it from the card the scheduler holds
    const first = firstReview.get(id);
    const imported = w?.introducedAt === 1; // the marker introduceWord leaves on imported studied words
    let seed: { ts: number; strength: number } | undefined;
    if (imported) {
      const strength = first ? first.prevCard.stability : Math.max(...items.map((i) => i.card.stability));
      seed = { ts: created, strength: Math.max(2, strength) };
    }
    out.push({ id, since, seed });
  }
  for (const id of data.pending) {
    if (own.has(id)) continue;
    const w = wordById.get(id);
    out.push({ id, since: w?.createdAt ?? 0 });
  }
  return { words: out, reviews };
}

export async function loadLevelInput(): Promise<LevelInput> {
  const { pendingNewWords } = await import('./queue');
  const [words, items, reviews, pending] = await Promise.all([
    db.words.toArray(),
    db.items.toArray(),
    db.reviews.toArray(),
    pendingNewWords(),
  ]);
  return levelInput({ words, items, reviews, pending });
}

export type Range = '1w' | '1m' | '6m' | '1y' | '2y' | '5y';
export const RANGES: { id: Range; label: string; days: number; stepHours: number }[] = [
  { id: '1w', label: '1W', days: 7, stepHours: 3 },
  { id: '1m', label: '1M', days: 30, stepHours: 24 },
  { id: '6m', label: '6M', days: 182, stepHours: 24 },
  { id: '1y', label: '1Y', days: 365, stepHours: 24 },
  { id: '2y', label: '2Y', days: 730, stepHours: 24 * 7 },
  { id: '5y', label: '5Y', days: 1826, stepHours: 24 * 7 },
];

/** Sample times for a range, oldest first, ending exactly at `now`. */
export function sampleTimes(range: Range, now: number): number[] {
  const r = RANGES.find((x) => x.id === range)!;
  const step = r.stepHours * 3_600_000;
  const n = Math.round((r.days * DAY) / step);
  const out: number[] = [];
  for (let k = n; k >= 0; k--) out.push(now - k * step);
  return out;
}
