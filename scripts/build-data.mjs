// Builds the static data the app loads at runtime into public/data (git-ignored):
//  - strokes/<char>.json  from hanzi-writer-data (Make Me a Hanzi, Arphic PL / LGPL)
//  - dict.json            compact CC-CEDICT (CC BY-SA 4.0) from cedict-json
//  - chars.v1.json       character breakdowns from Make Me a Hanzi dictionary.txt (LGPL)
//  - sentences.v1.json + sentence-index.v1.json
//                         Tatoeba example sentences (CC BY 2.0 FR), simplified, split into words
//  - skritter/*.txt|tsv   the user's Skritter exports + index.json
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isHan, keepSentence, makeLexicon, segment, toSimplified, tokenPinyin } from './sentences-lib.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const out = path.join(root, 'public', 'data');
fs.mkdirSync(out, { recursive: true });

// 1. Stroke data
const strokesSrc = path.dirname(require.resolve('hanzi-writer-data/package.json'));
const strokesOut = path.join(out, 'strokes');
fs.mkdirSync(strokesOut, { recursive: true });
const strokeFiles = fs.readdirSync(strokesSrc).filter((f) => f.endsWith('.json') && f !== 'package.json');
if (fs.readdirSync(strokesOut).length < strokeFiles.length) {
  for (const f of strokeFiles) fs.copyFileSync(path.join(strokesSrc, f), path.join(strokesOut, f));
  console.log(`strokes: copied ${strokeFiles.length} characters`);
} else {
  console.log(`strokes: ${strokeFiles.length} characters already present`);
}

// 2. Dictionary: [simplified, traditional-or-empty, numbered pinyin, definitions joined by "; "]
const dictOut = path.join(out, 'dict.json');
if (!fs.existsSync(dictOut)) {
  const cedictPath = path.join(root, 'node_modules', 'cedict-json', 'cedict.json');
  const cedict = JSON.parse(fs.readFileSync(cedictPath, 'utf8'));
  const rows = [];
  for (const e of cedict) {
    if (!/[㐀-鿿]/.test(e.simplified)) continue;
    rows.push([e.simplified, e.traditional === e.simplified ? '' : e.traditional, e.pinyin, e.english.join('; ')]);
  }
  fs.writeFileSync(dictOut, JSON.stringify(rows));
  console.log(`dict: ${rows.length} entries`);
} else {
  console.log('dict: already present');
}

// 2b. Homophones: for each syllable+tone, a common character that has only that reading.
// Text-to-speech often misreads rare characters and radicals (亠 -> shén instead of tóu), so for
// single characters the app speaks this unambiguous homophone instead (亠 tou2 -> 头).
const homOut = path.join(out, 'homophones.json');
if (!fs.existsSync(homOut)) {
  const cedictPath = path.join(root, 'node_modules', 'cedict-json', 'cedict.json');
  const cedict = JSON.parse(fs.readFileSync(cedictPath, 'utf8'));
  const norm = (p) => p.toLowerCase().replace(/u:/g, 'v').replace(/ü/g, 'v').replace(/\s+/g, '');
  const usage = new Map(); // how many dictionary words use each character
  const readingCount = new Map(); // char -> Map(reading -> number of words using it with that reading)
  for (const e of cedict) {
    for (const c of new Set(e.simplified)) usage.set(c, (usage.get(c) ?? 0) + 1);
    if (/^[A-Z]/.test(e.pinyin)) continue; // proper nouns
    const chars = [...e.simplified];
    const syl = e.pinyin.split(/\s+/).map(norm);
    if (chars.length !== syl.length) continue;
    chars.forEach((c, k) => {
      if (!/^[a-z]+[1-5]$/.test(syl[k])) return;
      if (!readingCount.has(c)) readingCount.set(c, new Map());
      const m = readingCount.get(c);
      m.set(syl[k], (m.get(syl[k]) ?? 0) + 1);
    });
  }
  const best = {};
  for (const [c, m] of readingCount) {
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    const [r, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    // only characters that are common and (almost) always read this way
    if (r.endsWith('5') || total < 8 || n / total < 0.95) continue;
    if (!best[r] || total > (readingCount.get(best[r]) ? [...readingCount.get(best[r]).values()].reduce((a, b) => a + b, 0) : 0)) best[r] = c;
  }
  fs.writeFileSync(homOut, JSON.stringify(best));
  console.log(`homophones: ${Object.keys(best).length} syllables`);
}

// 2c. Character breakdowns: { [char]: [definition, pinyin, decomposition, etymology type, hint,
// semantic part, phonetic part, radical, strokes] }. `strokes` has one letter per stroke: the
// index of the top-level component that stroke belongs to, or '-' when it isn't matched.
const charsOut = path.join(out, 'chars.v1.json');
if (!fs.existsSync(charsOut)) {
  const src = path.join(root, 'data', 'makemeahanzi', 'dictionary.txt');
  const chars = {};
  for (const line of fs.readFileSync(src, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line);
    const e = d.etymology ?? {};
    chars[d.character] = [
      d.definition ?? '',
      (d.pinyin ?? []).join(', '),
      d.decomposition ?? '',
      e.type ?? '',
      e.hint ?? '',
      e.semantic ?? '',
      e.phonetic ?? '',
      d.radical ?? '',
      (d.matches ?? []).map((m) => (Array.isArray(m) && m.length ? String(m[0]) : '-')).join(''),
    ];
  }
  fs.writeFileSync(charsOut, JSON.stringify(chars));
  console.log(`chars: ${Object.keys(chars).length} characters`);
} else {
  console.log('chars: already present');
}

// 2d. Example sentences from Tatoeba (CC BY 2.0 FR).
//  sentences.v1.json:      [[tokens joined by ' ', pinyin per token joined by ' ', English], ...]
//  sentence-index.v1.json: { word: [sentence numbers] }, at most 12 per word, best first: sentences
//                          where it is a whole word, then shorter ones. Single characters are indexed too.
const sentOut = path.join(out, 'sentences.v1.json');
const sentIdxOut = path.join(out, 'sentence-index.v1.json');
if (!fs.existsSync(sentOut) || !fs.existsSync(sentIdxOut)) {
  const { pinyin } = require('pinyin-pro');
  const cedict = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'cedict-json', 'cedict.json'), 'utf8'));
  const lex = makeLexicon(cedict, fs.readFileSync(path.join(root, 'data', 'jieba', 'dict.txt.small'), 'utf8'));
  const pairs = JSON.parse(
    fs.readFileSync(require.resolve('tatoeba-sentence-pairs-in-mandarin-chinese-english/sentences.json'), 'utf8'),
  );
  // one entry per Simplified sentence, with its shortest English translation
  const bySimp = new Map();
  for (const [, zh, , en] of pairs) {
    const text = toSimplified(zh.replace(/\s+/g, ''), lex);
    if (!keepSentence(text) || !en) continue;
    const prev = bySimp.get(text);
    if (!prev || en.length < prev.en.length) bySimp.set(text, { en });
  }
  const sentences = [];
  const candidates = new Map(); // word -> [{ n, score }]
  for (const [text, { en }] of bySimp) {
    const tokens = segment(text, lex);
    const ctx = pinyin(text, { type: 'array', toneType: 'num', toneSandhi: false });
    if (ctx.length !== [...text].length) continue; // can't line readings up with characters
    const py = tokenPinyin(tokens, lex, ctx);
    const n = sentences.length;
    sentences.push([tokens.join(' '), py.join(' '), en]);
    const hanLen = [...text].filter(isHan).length;
    const whole = new Set(tokens);
    const chars = [...text];
    const seen = new Set();
    for (let i = 0; i < chars.length; i++) {
      for (let len = 1; len <= lex.maxLen && i + len <= chars.length; len++) {
        const w = chars.slice(i, i + len).join('');
        if (seen.has(w) || !isHan(chars[i + len - 1])) break;
        if (len > 1 && !lex.simpWords.has(w)) continue;
        seen.add(w);
        const score = (whole.has(w) ? 0 : 100) + Math.abs(hanLen - 9);
        if (!candidates.has(w)) candidates.set(w, []);
        candidates.get(w).push({ n, score });
      }
    }
  }
  const best = new Map();
  for (const [w, list] of candidates) best.set(w, list.sort((a, b) => a.score - b.score).slice(0, 12).map((x) => x.n));
  // keep only the sentences some word points to, and renumber them
  const used = [...new Set([...best.values()].flat())].sort((a, b) => a - b);
  const renum = new Map(used.map((n, k) => [n, k]));
  const index = {};
  for (const [w, list] of best) index[w] = list.map((n) => renum.get(n));
  fs.writeFileSync(sentOut, JSON.stringify(used.map((n) => sentences[n])));
  fs.writeFileSync(sentIdxOut, JSON.stringify(index));
  console.log(`sentences: ${used.length} sentences, ${Object.keys(index).length} words indexed`);
} else {
  console.log('sentences: already present');
}

// 3. Skritter exports bundled for one-tap import
const skSrc = path.join(root, 'data', 'skritter-exports');
const skOut = path.join(out, 'skritter');
fs.mkdirSync(skOut, { recursive: true });
const files = fs.existsSync(skSrc) ? fs.readdirSync(skSrc).filter((f) => /\.(txt|tsv)$/.test(f)).sort() : [];
for (const f of files) fs.copyFileSync(path.join(skSrc, f), path.join(skOut, f));
fs.writeFileSync(path.join(skOut, 'index.json'), JSON.stringify(files));
console.log(`skritter: ${files.length} export files`);
