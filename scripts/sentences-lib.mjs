// Example-sentence helpers used by build-data.mjs (and its tests): Traditional -> Simplified,
// word segmentation and pinyin, all driven by CC-CEDICT.

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
// punctuation a sentence may contain (anything else, e.g. Latin letters or digits, drops it)
const PUNCT = '，。！？、：；“”‘’《》〈〉…—·（）「」『』～ ';

export const isHan = (c) => HAN.test(c);

/**
 * Build the lookups the other helpers need from cedict-json entries and, optionally, a word
 * frequency list in jieba's format ("word freq pos" per line).
 */
export function makeLexicon(cedict, freqText = '') {
  const simpWords = new Map(); // simplified word -> lower-case readings (numbered, syllables joined)
  const simpChars = new Set();
  const tradWord = new Map(); // traditional word -> simplified word (most frequent)
  const tradCount = new Map();
  let maxLen = 1;
  for (const e of cedict) {
    const s = e.simplified;
    const t = e.traditional;
    if (!isHan(s[0])) continue;
    for (const c of s) simpChars.add(c);
    const len = [...s].length;
    if (len > maxLen) maxLen = len;
    if (!simpWords.has(s)) simpWords.set(s, []);
    // proper nouns (capitalised pinyin) give no reading for ordinary use
    if (!/^[A-Z]/.test(e.pinyin)) {
      const p = e.pinyin.toLowerCase().replace(/u:/g, 'v').replace(/\s+/g, '');
      const list = simpWords.get(s);
      if (!list.includes(p)) list.push(p);
    }
    if (t !== s) {
      const key = `${t}\u0000${s}`;
      tradCount.set(key, (tradCount.get(key) ?? 0) + 1);
    }
  }
  const best = new Map();
  for (const [key, n] of tradCount) {
    const [t, s] = key.split('\u0000');
    if (!best.has(t) || best.get(t).n < n) best.set(t, { s, n });
  }
  for (const [t, { s }] of best) tradWord.set(t, s);
  const freq = new Map();
  let total = 0;
  for (const line of freqText.split('\n')) {
    const [w, f] = line.trim().split(/\s+/);
    const n = Number(f);
    if (!w || !n || !isHan(w[0])) continue;
    freq.set(w, (freq.get(w) ?? 0) + n);
    total += n;
  }
  return { simpWords, simpChars, tradWord, freq, logTotal: Math.log(total || 1), maxLen: Math.min(maxLen, 8) };
}

/** True if the sentence uses characters that only exist in Traditional writing. */
export function isTraditional(text, lex) {
  for (const c of text) if (isHan(c) && !lex.simpChars.has(c) && lex.tradWord.has(c)) return true;
  return false;
}

/** Convert a Traditional sentence to Simplified, longest dictionary word first. */
export function toSimplified(text, lex) {
  if (!isTraditional(text, lex)) return text;
  const chars = [...text];
  let out = '';
  for (let i = 0; i < chars.length; ) {
    let done = false;
    for (let n = Math.min(lex.maxLen, chars.length - i); n >= 1; n--) {
      const w = chars.slice(i, i + n).join('');
      const s = lex.tradWord.get(w);
      if (s && [...s].length === n) {
        out += s;
        i += n;
        done = true;
        break;
      }
    }
    if (!done) out += chars[i++];
  }
  return out;
}

/** Sentences worth showing: 4-30 Han characters, nothing but Han and Chinese punctuation. */
export function keepSentence(text) {
  let han = 0;
  for (const c of text) {
    if (isHan(c)) han++;
    else if (!PUNCT.includes(c)) return false;
  }
  return han >= 4 && han <= 30;
}

/**
 * Split a run of Han characters into words: the most probable split (as jieba does), where a
 * word's probability is its frequency. Candidate words are dictionary or frequency-list words;
 * words with no known frequency count as very rare, unknown single characters even rarer.
 */
export function segmentHan(run, lex) {
  const chars = [...run];
  const n = chars.length;
  const cost = (w) => {
    const f = lex.freq.get(w);
    if (f) return lex.logTotal - Math.log(f);
    if (lex.simpWords.has(w)) return lex.logTotal; // known word, no frequency: like a count of 1
    return lex.logTotal + 5; // a character on its own that no list knows
  };
  const best = Array(n + 1).fill(Infinity);
  const from = Array(n + 1).fill(0);
  best[0] = 0;
  for (let i = 0; i < n; i++) {
    if (best[i] === Infinity) continue;
    for (let len = 1; len <= lex.maxLen && i + len <= n; len++) {
      const w = chars.slice(i, i + len).join('');
      if (len > 1 && !lex.simpWords.has(w) && !lex.freq.has(w)) continue;
      const c = best[i] + cost(w);
      if (c < best[i + len]) {
        best[i + len] = c;
        from[i + len] = i;
      }
    }
  }
  const words = [];
  for (let j = n; j > 0; j = from[j]) words.unshift(chars.slice(from[j], j).join(''));
  return words;
}

/** Split a sentence into tokens: dictionary words and single punctuation marks. */
export function segment(text, lex) {
  const out = [];
  let run = '';
  for (const c of text) {
    if (isHan(c)) run += c;
    else {
      if (run) out.push(...segmentHan(run, lex));
      run = '';
      if (c.trim()) out.push(c);
    }
  }
  if (run) out.push(...segmentHan(run, lex));
  return out;
}

/**
 * Pinyin for each token (numbered, syllables joined; punctuation stays as is). Words of two or
 * more characters with a single dictionary reading use it; everything else uses `contextReading`,
 * a per-character reading of the whole sentence (e.g. from pinyin-pro), so 了/得/还 read in context.
 */
export function tokenPinyin(tokens, lex, contextReading) {
  const out = [];
  let k = 0; // index into the sentence's characters
  for (const t of tokens) {
    const chars = [...t];
    if (!isHan(chars[0])) {
      out.push(t);
      k += chars.length;
      continue;
    }
    const readings = lex.simpWords.get(t) ?? [];
    const ctx = chars.map((_, i) => contextReading[k + i] ?? '').join('');
    if (chars.length > 1 && readings.length === 1) out.push(readings[0]);
    else if (chars.length > 1 && readings.includes(ctx)) out.push(ctx);
    else if (chars.length > 1 && readings.length > 1) out.push(readings[0]);
    else out.push(ctx || readings[0] || '');
    k += chars.length;
  }
  fixDe(tokens, out);
  return out.map((p) => p.replace(/([a-zü])0/g, '$15').replace(/ü/g, 'v'));
}

const DEI_BEFORE = new Set(['我', '你', '他', '她', '它', '我们', '你们', '他们', '她们', '咱们', '大家', '就', '还', '也', '都', '必须', '总', '非', '可', '只']);

/**
 * 得 on its own: děi "must" after a subject or adverb (你得走), dé "get" before 了/到 or at the
 * start, and the particle de after a verb or adjective (跑得快). Readings from context tools
 * default to dé, which is the least common of the three.
 */
function fixDe(tokens, out) {
  tokens.forEach((t, i) => {
    if (t !== '得') return;
    const prev = tokens[i - 1];
    const next = tokens[i + 1];
    if (!prev || !isHan(prev[0]) || next === '了' || next === '到') out[i] = 'de2';
    else if (DEI_BEFORE.has(prev)) out[i] = 'dei3';
    else out[i] = 'de5';
    // 长得 "to look (like)": zhǎng, which context readers often get wrong
    if (prev === '长') out[i - 1] = 'zhang3';
  });
}
