// Character breakdowns from Make Me a Hanzi's dictionary.txt (built into data/chars.v1.json).

/** [definition, pinyin, decomposition, etymology type, hint, semantic, phonetic, radical, strokes] */
export type CharRow = [string, string, string, string, string, string, string, string, string];

export type EtymType = 'pictophonetic' | 'ideographic' | 'pictographic' | '';
export type Role = 'meaning' | 'sound' | 'part';

export interface Component {
  char: string;
  /** which top-level part of the character it belongs to (indexes `CharInfo.strokeGroups`) */
  group: number;
  role: Role;
  pinyin: string; // tone marks, first reading ('' if unknown)
  meaning: string; // short gloss ('' if unknown)
}

export interface CharInfo {
  char: string;
  definition: string;
  pinyin: string;
  decomposition: string;
  type: EtymType;
  hint: string;
  semantic: string;
  phonetic: string;
  radical: string;
  /** for each stroke, the index of the top-level part it belongs to (-1 = unknown) */
  strokeGroups: number[];
}

const ARITY: Record<string, number> = {
  '⿰': 2, '⿱': 2, '⿲': 3, '⿳': 3, '⿴': 2, '⿵': 2, '⿶': 2, '⿷': 2, '⿸': 2, '⿹': 2, '⿺': 2, '⿻': 2,
};

type Node = string | { op: string; parts: Node[] };

/** Parse an ideographic description sequence ("⿰女马", "⿱⿰木木土"). Unknown parts are '？'. */
export function parseIds(ids: string): Node {
  const chars = Array.from(ids);
  let i = 0;
  const read = (): Node => {
    const c = chars[i++];
    if (c === undefined) return '？';
    const n = ARITY[c];
    if (!n) return c;
    const parts: Node[] = [];
    for (let k = 0; k < n; k++) parts.push(read());
    return { op: c, parts };
  };
  return read();
}

function leaves(n: Node): string[] {
  return typeof n === 'string' ? [n] : n.parts.flatMap(leaves);
}

let table: Record<string, CharRow> | null = null;
let reverse: Map<string, string[]> | null = null;
let bySound: Map<string, string[]> | null = null;
let byMeaning: Map<string, string[]> | null = null;
let loading: Promise<void> | null = null;

export function setCharRows(rows: Record<string, CharRow>) {
  table = rows;
  reverse = null;
  bySound = null;
  byMeaning = null;
}

export function charsLoaded() {
  return table !== null;
}

export function loadChars(): Promise<void> {
  if (table) return Promise.resolve();
  if (!loading) {
    loading = fetch(new URL('data/chars.v1.json', document.baseURI).href)
      .then((r) => {
        if (!r.ok) throw new Error(`character data download failed (${r.status})`);
        return r.json();
      })
      .then((r: Record<string, CharRow>) => setCharRows(r))
      .catch((e) => {
        loading = null;
        throw e;
      });
  }
  return loading;
}

export function charInfo(c: string): CharInfo | undefined {
  const r = table?.[c];
  if (!r) return undefined;
  return {
    char: c,
    definition: r[0],
    pinyin: r[1],
    decomposition: r[2],
    type: (r[3] as EtymType) || '',
    hint: r[4].replace(/\s+/g, ' ').trim(),
    semantic: r[5],
    phonetic: r[6],
    radical: r[7],
    strokeGroups: Array.from(r[8]).map((x) => (x === '-' ? -1 : Number(x))),
  };
}

/** "to believe, to wish for; to consider" -> "to believe" */
export function shortGloss(def: string): string {
  return def.split(/[;,]/)[0].trim();
}

/**
 * The parts a character is made of, in writing order. Nested parts are flattened to their own
 * pieces, each keeping the top-level group it belongs to. Unknown pieces ('？') are left out.
 */
export function components(c: string): Component[] {
  const info = charInfo(c);
  if (!info || !info.decomposition) return [];
  const root = parseIds(info.decomposition);
  if (typeof root === 'string') return []; // no structure: the character is its own building block
  const out: Component[] = [];
  root.parts.forEach((part, group) => {
    for (const leaf of leaves(part)) {
      if (leaf === '？' || leaf === c) continue;
      const li = charInfo(leaf);
      const role: Role =
        info.type === 'pictophonetic' && leaf === info.semantic
          ? 'meaning'
          : info.type === 'pictophonetic' && leaf === info.phonetic
            ? 'sound'
            : 'part';
      out.push({ char: leaf, group, role, pinyin: li ? li.pinyin.split(',')[0].trim() : '', meaning: li ? shortGloss(li.definition) : '' });
    }
  });
  return out;
}

/** Plain syllable and tone from tone-marked pinyin: "mǎ" -> { base: 'ma', tone: 3 } */
export function unmark(p: string): { base: string; tone: number } {
  const MARKS: Record<string, [string, number]> = {};
  const rows: [string, string][] = [
    ['a', 'āáǎà'], ['e', 'ēéěè'], ['i', 'īíǐì'], ['o', 'ōóǒò'], ['u', 'ūúǔù'], ['ü', 'ǖǘǚǜ'],
  ];
  for (const [base, marks] of rows) Array.from(marks).forEach((m, k) => (MARKS[m] = [base, k + 1]));
  let tone = 5;
  let base = '';
  for (const ch of p.trim().toLowerCase()) {
    const m = MARKS[ch];
    if (m) {
      base += m[0];
      tone = m[1];
    } else base += ch;
  }
  return { base: base.replace(/[^a-zü]/g, ''), tone };
}

const INITIALS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w'];
const finalOf = (base: string) => {
  const ini = INITIALS.find((i) => base.startsWith(i)) ?? '';
  return base.slice(ini.length);
};

export type SoundMatch = 'same' | 'tone' | 'rhyme' | 'different';

/** How close a character's reading is to its sound part's reading. */
export function soundMatch(charPinyin: string, phoneticPinyin: string): SoundMatch {
  const a = unmark(charPinyin.split(',')[0]);
  const b = unmark(phoneticPinyin.split(',')[0]);
  if (!a.base || !b.base) return 'different';
  if (a.base === b.base) return a.tone === b.tone ? 'same' : 'tone';
  const fa = finalOf(a.base);
  if (fa && fa === finalOf(b.base)) return 'rhyme';
  return 'different';
}

/** One sentence on how the character is built. */
export function explain(info: CharInfo): string {
  const gloss = (c: string) => {
    const i = charInfo(c);
    return i ? shortGloss(i.definition) : '';
  };
  if (info.type === 'pictophonetic' && info.semantic && info.phonetic) {
    const meaning = info.hint || gloss(info.semantic);
    const ph = charInfo(info.phonetic)?.pinyin.split(',')[0].trim();
    return `Meaning from ${info.semantic}${meaning ? ` (${meaning})` : ''}, sound from ${info.phonetic}${ph ? ` (${ph})` : ''}.`;
  }
  if (info.type === 'pictographic') return info.hint ? `A picture: ${info.hint.replace(/^./, (x) => x.toLowerCase())}.` : 'A picture of what it means.';
  if (info.hint) return /[.!?]$/.test(info.hint) ? info.hint : `${info.hint}.`;
  return '';
}

/** Every character that uses `c` as a part, at any depth. */
export function charsWithComponent(c: string): string[] {
  if (!table) return [];
  if (!reverse) {
    reverse = new Map();
    for (const [ch, r] of Object.entries(table)) {
      if (!r[2]) continue;
      for (const leaf of new Set(leaves(parseIds(r[2])))) {
        if (leaf === '？' || leaf === ch) continue;
        const list = reverse.get(leaf);
        if (list) list.push(ch);
        else reverse.set(leaf, [ch]);
      }
    }
  }
  return reverse.get(c) ?? [];
}

/** Characters that use `c` as their sound part ('sound') or meaning part ('meaning'). */
export function charsWithRole(c: string, role: 'sound' | 'meaning'): string[] {
  if (!table) return [];
  if (!bySound || !byMeaning) {
    bySound = new Map();
    byMeaning = new Map();
    const add = (m: Map<string, string[]>, k: string, ch: string) => {
      const list = m.get(k);
      if (list) list.push(ch);
      else m.set(k, [ch]);
    };
    for (const [ch, r] of Object.entries(table)) {
      if (r[3] !== 'pictophonetic') continue;
      if (r[6]) add(bySound, r[6], ch);
      if (r[5]) add(byMeaning, r[5], ch);
    }
  }
  return (role === 'sound' ? bySound : byMeaning).get(c) ?? [];
}

/**
 * Up to `limit` characters that also use `c`: characters you study first, then the most common
 * (by `usage`, e.g. how many dictionary words use them). Characters no word uses are left out
 * unless you study them. With a role, only characters that use `c` as their sound or meaning part.
 */
export function alsoUses(c: string, studied: Set<string>, usage: (ch: string) => number, limit = 12, role?: 'sound' | 'meaning'): string[] {
  const list = role ? charsWithRole(c, role) : charsWithComponent(c);
  return list
    .filter((x) => studied.has(x) || usage(x) > 0)
    .sort((a, b) => Number(studied.has(b)) - Number(studied.has(a)) || usage(b) - usage(a))
    .slice(0, limit);
}

/** The role of each top-level part of a character (index = group in `strokeGroups`). */
export function groupRoles(c: string): Role[] {
  const info = charInfo(c);
  if (!info) return [];
  const n = Math.max(0, ...info.strokeGroups) + 1;
  const roles: Role[] = Array(n).fill('part');
  for (const p of components(c)) if (p.role !== 'part') roles[p.group] = p.role;
  return roles;
}

/** A starting point for a mnemonic: "妈 = 女 woman (meaning) + 马 mǎ (sound)", one line per character. */
export function mnemonicFromBreakdown(word: string): string {
  const lines: string[] = [];
  for (const c of new Set(Array.from(word))) {
    const info = charInfo(c);
    if (!info) continue;
    const parts = components(c).filter((p, i, a) => a.findIndex((q) => q.char === p.char) === i);
    const desc = parts.map((p) =>
      p.role === 'sound' ? `${p.char} ${p.pinyin} (sound)` : p.role === 'meaning' ? `${p.char} ${p.meaning} (meaning)` : `${p.char} ${p.meaning}`.trim(),
    );
    const hint = info.type !== 'pictophonetic' && info.hint ? ` — ${info.hint.replace(/[.]$/, '')}` : '';
    if (desc.length) lines.push(`${c} = ${desc.join(' + ')}${hint}`);
    else if (info.hint) lines.push(`${c}: ${info.hint.replace(/[.]$/, '')}`);
  }
  return lines.join('\n');
}
