import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { alsoUses, charInfo, charsWithRole, groupRoles, mnemonicFromBreakdown, components, explain, parseIds, setCharRows, soundMatch, unmark, type CharRow } from '../src/lib/chars';

beforeAll(() => {
  // the real data, as built by scripts/build-data.mjs
  const rows: Record<string, CharRow> = {};
  for (const line of readFileSync('data/makemeahanzi/dictionary.txt', 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line);
    const e = d.etymology ?? {};
    rows[d.character] = [
      d.definition ?? '', (d.pinyin ?? []).join(', '), d.decomposition ?? '', e.type ?? '', e.hint ?? '',
      e.semantic ?? '', e.phonetic ?? '', d.radical ?? '',
      (d.matches ?? []).map((m: number[] | null) => (Array.isArray(m) && m.length ? String(m[0]) : '-')).join(''),
    ];
  }
  setCharRows(rows);
});

it('parses ideographic description sequences', () => {
  expect(parseIds('⿰女马')).toEqual({ op: '⿰', parts: ['女', '马'] });
  expect(parseIds('⿱⿰木木土')).toEqual({ op: '⿱', parts: [{ op: '⿰', parts: ['木', '木'] }, '土'] });
  expect(parseIds('⿲彳丨亍')).toEqual({ op: '⿲', parts: ['彳', '丨', '亍'] });
  expect(parseIds('⿰女')).toEqual({ op: '⿰', parts: ['女', '？'] }); // truncated input
  expect(parseIds('口')).toBe('口');
});

it('labels the meaning and sound parts of a sound-meaning character', () => {
  const c = components('妈');
  expect(c.map((x) => [x.char, x.role, x.group])).toEqual([
    ['女', 'meaning', 0],
    ['马', 'sound', 1],
  ]);
  expect(c[1].pinyin).toBe('mǎ');
  expect(c[1].meaning).toBe('horse');
  expect(charInfo('妈')!.strokeGroups).toEqual([0, 0, 0, 1, 1, 1]);
});

it('treats other characters as plain parts and skips unknown pieces', () => {
  expect(components('我').map((x) => [x.char, x.role])).toEqual([
    ['扌', 'part'],
    ['戈', 'part'],
  ]);
  expect(components('马').map((x) => x.char)).toEqual(['一']); // ⿹？一
  expect(components('一')).toEqual([]);
});

it('explains how a character is built', () => {
  expect(explain(charInfo('妈')!)).toBe('Meaning from 女 (woman), sound from 马 (mǎ).');
  expect(explain(charInfo('我')!)).toBe('A hand 扌 holding a weapon 戈.');
  expect(explain(charInfo('口')!)).toBe('A picture: an open mouth.');
});

it('compares a character with its sound part', () => {
  expect(unmark('mǎ')).toEqual({ base: 'ma', tone: 3 });
  expect(unmark('lǜ')).toEqual({ base: 'lü', tone: 4 });
  expect(unmark('men')).toEqual({ base: 'men', tone: 5 });
  expect(soundMatch('mā', 'mǎ')).toBe('tone');
  expect(soundMatch('mǎ', 'mǎ')).toBe('same');
  expect(soundMatch('qíng', 'qīng')).toBe('tone');
  expect(soundMatch('jìng', 'qīng')).toBe('rhyme');
  expect(soundMatch('rèn', 'rén')).toBe('tone');
  expect(soundMatch('tā', 'yě')).toBe('different');
});

it('finds other characters with the same part, studied ones first, skipping unused ones', () => {
  const usage = (c: string) => ({ 吗: 50, 码: 30, 骂: 10, 妈: 40, 驾: 5 })[c] ?? 0;
  const list = alsoUses('马', new Set(['骂']), usage);
  expect(list).toEqual(['骂', '吗', '妈', '码', '驾']); // 犸 etc. are used by no word: left out
});

it('lists only characters that share the part in the same role', () => {
  const usage = () => 1;
  expect(charsWithRole('马', 'sound')).toEqual(expect.arrayContaining(['妈', '吗', '码', '骂']));
  const sound = alsoUses('马', new Set(), usage, 100, 'sound');
  expect(sound).toEqual(expect.arrayContaining(['妈', '吗']));
  expect(sound).not.toContain('验'); // contains 马, but its sound comes from 佥
  expect(alsoUses('讠', new Set(), usage, 500, 'meaning')).toContain('说');
});

it('knows the role of each stroke group', () => {
  expect(groupRoles('妈')).toEqual(['meaning', 'sound']);
  expect(groupRoles('我')).toEqual(['part', 'part']);
});

it('drafts a mnemonic from the breakdown', () => {
  expect(mnemonicFromBreakdown('妈妈')).toBe('妈 = 女 woman (meaning) + 马 mǎ (sound)');
  expect(mnemonicFromBreakdown('我')).toBe('我 = 扌 hand + 戈 spear — A hand 扌 holding a weapon 戈');
  expect(mnemonicFromBreakdown('abc')).toBe('');
});
