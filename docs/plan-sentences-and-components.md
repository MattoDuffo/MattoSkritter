# Plan: example sentences (1) and character breakdown (2)

**Status: built (2026-12-18).** Differences from the plan below: sentences are split into words with
jieba's word frequencies (most probable split, `data/jieba/`) rather than plain longest match, with
small reading rules for 得 and 长得; the sentence data is about 2.6 MB gzipped (sentence-index 0.36 MB +
sentences 2.3 MB), more than estimated; on writing cards the sentence opens from an **Example**
button over the canvas, because the grading step has no room for it.

Both features follow the pattern the app already uses for the dictionary: `scripts/build-data.mjs`
turns open data into compact JSON in `public/data/`, the app downloads it lazily the first time it
is needed, and the service worker keeps it for offline use (`/data/` is cached CacheFirst in
`vite.config.ts`). Nothing new is stored per user, so backups and the database schema don't change.

Build order: **feature 2 first** (smaller, data is already in the same family as the stroke data),
then feature 1.

---

## Feature 2 — Character breakdown (components, meaning, sound hint)

### Data source
[Make Me a Hanzi](https://github.com/skishore/makemeahanzi) `dictionary.txt` (~2.5 MB, ~9,500
characters, same project and licence as the stroke data already used). One JSON object per line:

```json
{"character":"妈","definition":"mother, mama","pinyin":["mā"],"decomposition":"⿰女马",
 "etymology":{"type":"pictophonetic","phonetic":"马","semantic":"女","hint":"woman"},
 "radical":"女","matches":[[0],[0],[0],[1],[1],[1]]}
```

- `decomposition`: structure (⿰ left-right, ⿱ top-bottom, …) and the components.
- `etymology`: `pictophonetic` (meaning part + sound part), `ideographic` or `pictographic`, plus a
  one-line hint ("A woman 女 with a son 子").
- `matches`: for every stroke, which component it belongs to. This lets the writing card colour
  each component's strokes.

**Getting it:** commit a copy pinned to a known commit at `data/makemeahanzi/dictionary.txt`
(it is not on npm). It's available from raw.githubusercontent.com, so the build needs no network.

### Build step (`build-data.mjs`, new section 4)
Write `public/data/chars.json`: `{ [char]: [definition, pinyin, decomposition, etymType, hint,
semantic, phonetic, radical, matches] }`. Drop the fields the app doesn't use, and keep only
characters that have stroke data or appear in CEDICT. Expected size is about 1.2 MB (≈350 KB gzipped).

### App code
- `src/lib/chars.ts` (new): `loadChars()`, `charInfo(c)`, and `components(c)`. `components(c)`
  expands the IDS string into a list of `{ char, role: 'meaning' | 'sound' | 'part', meaning, pinyin }`
  and goes recursively one level deeper when a component itself breaks down further. It also exposes
  a reverse index, `charsWithComponent(c)` ("other characters using 马: 吗 妈 码 骂 …"), sorted by
  whether you're studying them and then by how common they are.
- **Word page** (`src/screens/WordPage.tsx`): a new **"Breakdown"** card for each character:
  - A big character with its components below, each labelled *meaning* / *sound* / *part*, with
    pinyin and meaning. Tapping a component opens that component's page.
  - The hint sentence ("woman", "A woman 女 with a son 子") and the type in plain words ("Sound
    from 马 mǎ, meaning from 女 woman").
  - A **sound check**: "马 is read mǎ → 妈 is mā (same sound, different tone)". Computed by
    comparing pinyin.
  - "Also uses 马": up to 12 characters, with the ones you already study marked.
- **Writing card, after grading** (`WritingCard.tsx` / `Writer.tsx`): a "Breakdown" button that
  briefly colours each component's strokes differently (using `matches`). It also shows the
  one-line hint under the character. This is a supporting visual, not a new card type.
- **Intro card** (`IntroCard.tsx`, Learn mode): show the one-line breakdown when a new word is
  introduced, which is when a memory hook helps most.
- **Mnemonic field:** a "Start from breakdown" button that pre-fills an empty mnemonic with
  "女 woman + 马 (sound mǎ)". You then edit it.

### Tests
`chars.test.ts`: IDS parsing (nested ⿱⿰ structures, unknown components shown as `？`), role
assignment, reverse index, and the sound-check comparison.

---

## Feature 1 — Example sentences

### Data source
[Tatoeba](https://tatoeba.org) Mandarin–English sentence pairs (CC BY 2.0 FR). Two ways to get them:

1. **Preferred:** the npm package
   [`tatoeba-sentence-pairs-in-mandarin-chinese-english`](https://www.npmjs.com/package/tatoeba-sentence-pairs-in-mandarin-chinese-english)
   (May 2026 snapshot, ~7 MB of `[cmnId, chinese, engId, english]`). Pin the exact version as a
   devDependency, the same as `cedict-json`. It works offline in CI and here.
2. **Fallback:** download `cmn-eng` from [Tatoeba's downloads page](https://tatoeba.org/en/downloads)
   in the build. That only works if `downloads.tatoeba.org` is reachable, which it isn't in this
   cloud session right now.

### Build step (`build-data.mjs`, new section 5)
1. **Normalise to Simplified.** Tatoeba mixes Traditional and Simplified (`我們試試看！`).
   Convert character by character using the traditional→simplified pairs in CEDICT, which is
   already loaded. Drop duplicates after conversion, keeping one English translation per sentence
   (the shortest).
2. **Filter.** Keep sentences that are 4–30 characters long and contain only Hanzi and normal
   punctuation. Drop sentences with Latin letters or digits.
3. **Pinyin.** Add pinyin per word using
   [`pinyin-pro`](https://www.npmjs.com/package/pinyin-pro) (build-time only, handles
   context-dependent readings such as 了/得/行/长). The app never downloads it.
4. **Split into words** by longest match against the CEDICT words, so each sentence is stored as a
   list of words. That gives word-level pinyin and tappable words in the app.
5. **Index.** For every CEDICT word, store up to 20 sentence ids, preferring short sentences
   built from common characters. Every single character also gets an index, so 认 finds sentences
   with 认为 too.
6. **Output.** Write `public/data/sentences.json` (the sentences: words, pinyin, English) and
   `public/data/sentence-index.json` (word → ids). Expect about 4–6 MB raw and about 1.5 MB
   gzipped, so both load lazily, only when a sentence is first shown.
   Name the files with a version number (`sentences.v1.json`) so that CacheFirst picks up later
   updates.

### Choosing which sentences to show (runtime, `src/lib/sentences.ts`)
Out of the up to 20 candidates, rank by **how many of the other words you already know** (your
`items` table), then by length. The first sentences you see are therefore ones you can mostly
read ("i+1"). A word with no sentence just doesn't show the section.

### App code
- `src/lib/sentences.ts` (new): `loadSentences()`, `sentencesFor(word, known, n)`.
- **Word page:** an **"Examples"** card with 3 sentences, plus a "More" button that shows up to 10.
  Each sentence has:
  - Chinese with the target word highlighted, word-level pinyin above it (hidden behind a tap, the
    same as the "Show pinyin" behaviour on writing reviews), and English below.
  - Play audio (the existing `speak()` and voice picker).
  - Tap any word to open its page and add it to a list. This is a small preview of the reader idea (#7).
- **Reveal card** (definition/reading answers, `RevealCard.tsx`) and the **writing card after
  grading:** one example sentence under the answer, the best-ranked one, with audio. A Settings
  toggle, **"Show example sentence on answers"**, defaults to on.
- **Intro card (Learn mode):** one example sentence when a new word is introduced.
- **Credits:** Tatoeba attribution in the README and on the Settings → About section, as CC BY
  requires.

### Tests
`sentences.test.ts`: traditional→simplified normalisation, word splitting, the index (word and
character lookups), and ranking by known words, using a small set of sample data. The current e2e
smoke test gets one extra check: the word page shows an Examples card.

---

## Order of work and size

| Step | What | Rough size |
|---|---|---|
| 1 | Vendor Make Me a Hanzi data, build `chars.json`, `chars.ts` + tests | small |
| 2 | Breakdown card on the word page, "also uses" list, mnemonic pre-fill | medium |
| 3 | Component colouring + hint on the writing card, intro card hint | medium |
| 4 | Add Tatoeba + pinyin-pro, build `sentences*.json` + tests | medium |
| 5 | Examples card on the word page (pinyin toggle, audio, tappable words) | medium |
| 6 | One sentence on reveal/writing/intro cards + Settings toggle, credits | small |

After each step: `npx tsc -b`, `npm test`, and a check in the emulated iPhone with Playwright, then a
push to `main` (which deploys). Every step can be released on its own.

## Risks and how they're handled
- **Sentence quality:** Tatoeba has some odd or overly literal sentences. Mitigation: length and
  known-word ranking, and a "hide this sentence" long-press (stored in `kv`) if it turns out to be
  needed.
- **Pinyin errors** on rare readings: pinyin-pro is good but not perfect. Mitigation: the target
  word's pinyin always comes from your own word entry, not from pinyin-pro.
- **Download size:** about 2 MB extra gzipped in total, downloaded once and only when used. The
  first-launch download is unchanged.
- **The npm sentence package** is a single-person snapshot. If it disappears, the build switches
  to Tatoeba's own export (the fallback above) without any app changes.
