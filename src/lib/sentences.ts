// Example sentences (Tatoeba, CC BY 2.0 FR), built into data/sentences.v1.json and
// data/sentence-index.v1.json by scripts/build-data.mjs.

/** [tokens joined by ' ', numbered pinyin per token joined by ' ', English] */
export type SentenceRow = [string, string, string];

export interface Sentence {
  /** words and punctuation, in order */
  tokens: string[];
  /** numbered pinyin per token (punctuation repeats itself) */
  pinyin: string[];
  en: string;
}

let rows: SentenceRow[] | null = null;
let index: Record<string, number[]> | null = null;
let loading: Promise<void> | null = null;

export function setSentenceData(r: SentenceRow[], i: Record<string, number[]>) {
  rows = r;
  index = i;
}

export function sentencesLoaded() {
  return rows !== null;
}

export function loadSentences(): Promise<void> {
  if (rows) return Promise.resolve();
  if (!loading) {
    const get = (f: string) =>
      fetch(new URL(`data/${f}`, document.baseURI).href).then((r) => {
        if (!r.ok) throw new Error(`example sentences download failed (${r.status})`);
        return r.json();
      });
    loading = Promise.all([get('sentences.v1.json'), get('sentence-index.v1.json')])
      .then(([r, i]) => setSentenceData(r, i))
      .catch((e) => {
        loading = null;
        throw e;
      });
  }
  return loading;
}

/** Every sentence (after loadSentences), as stored. */
export function sentenceRows(): SentenceRow[] {
  return rows ?? [];
}

export const toSentence = (r: SentenceRow): Sentence => ({ tokens: r[0].split(' '), pinyin: r[1].split(' '), en: r[2] });

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

/** Words you know: the words in your collection, and anything written only with characters you know. */
export interface Known {
  words: Set<string>;
  chars: Set<string>;
}

export function knownFrom(wordIds: Iterable<string>): Known {
  const words = new Set<string>();
  const chars = new Set<string>();
  for (const w of wordIds) {
    words.add(w);
    for (const c of w) if (HAN.test(c)) chars.add(c);
  }
  return { words, chars };
}

const isKnown = (t: string, k: Known) => k.words.has(t) || Array.from(t).every((c) => k.chars.has(c));

/**
 * Up to `n` example sentences for a word, the easiest for you first: fewest words you don't know
 * (besides the word itself). The build already put sentences where it is a whole word, of a
 * comfortable length, first; that order breaks ties.
 */
export function sentencesFor(word: string, known: Known, n = 3): Sentence[] {
  const ids = index?.[word] ?? [];
  if (!rows || !ids.length) return [];
  const scored = ids.map((id, order) => {
    const s = toSentence(rows![id]);
    const unknown = s.tokens.filter((t) => HAN.test(t) && !word.includes(t) && !t.includes(word) && !isKnown(t, known)).length;
    return { s, unknown, order };
  });
  return scored
    .sort((a, b) => a.unknown - b.unknown || a.order - b.order)
    .slice(0, n)
    .map((x) => x.s);
}

/** For each token, whether it is (part of) the first place the word appears in the sentence. */
export function highlightTokens(s: Sentence, word: string): boolean[] {
  const text = s.tokens.join('');
  const at = text.indexOf(word);
  if (at < 0 || !word) return s.tokens.map(() => false);
  const end = at + word.length;
  let pos = 0;
  return s.tokens.map((t) => {
    const start = pos;
    pos += t.length;
    return start < end && pos > at;
  });
}

export const sentenceText = (s: Sentence) => s.tokens.join('');
