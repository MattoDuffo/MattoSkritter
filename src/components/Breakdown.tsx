import { alsoUses, charInfo, components, explain, soundMatch, type CharInfo, type Component } from '../lib/chars';
import { charUsage } from '../lib/dict';
import { go } from '../router';

const ROLE_LABEL = { meaning: 'meaning', sound: 'sound', part: 'part' } as const;

const SOUND_TEXT = {
  same: 'same sound',
  tone: 'same sound, different tone',
  rhyme: 'similar sound (same ending)',
  different: 'the sound has changed over time',
} as const;

/** How each character of a word is built: its parts, what they add, and relatives. */
export function Breakdown({ word, studied }: { word: string; studied: Set<string> }) {
  const seen = new Set<string>();
  const blocks: { info: CharInfo; parts: Component[] }[] = [];
  for (const c of Array.from(word)) {
    if (seen.has(c)) continue;
    seen.add(c);
    const info = charInfo(c);
    if (!info) continue;
    // a part that appears twice (丶 in 为) is shown once
    const parts = components(c).filter((p, i, a) => a.findIndex((q) => q.char === p.char) === i);
    if (!parts.length && !info.hint) continue;
    blocks.push({ info, parts });
  }
  if (!blocks.length) return null;

  return (
    <div className="card">
      <h2>Breakdown</h2>
      {blocks.map(({ info, parts }) => (
        <CharBlock key={info.char} info={info} parts={parts} studied={studied} showChar={blocks.length > 1 || Array.from(word).length > 1} />
      ))}
    </div>
  );
}

function CharBlock({ info, parts, studied, showChar }: { info: CharInfo; parts: Component[]; studied: Set<string>; showChar: boolean }) {
  const text = explain(info);
  const sound = info.type === 'pictophonetic' && info.phonetic ? charInfo(info.phonetic) : undefined;
  const reading = info.pinyin.split(',')[0].trim();
  const soundReading = sound?.pinyin.split(',')[0].trim();
  // relatives: the sound part first (the most useful family), then the others
  const families = [...parts]
    .sort((a, b) => Number(b.role === 'sound') - Number(a.role === 'sound'))
    .slice(0, 3)
    .map((p) => {
      const others = (role?: 'sound' | 'meaning') => alsoUses(p.char, studied, charUsage, 9, role).filter((c) => c !== info.char).slice(0, 8);
      // characters sharing the part in the same role, or (if there are hardly any) any that contain it
      const same = p.role === 'part' ? [] : others(p.role);
      return same.length >= 2 ? { part: p, label: p.role, chars: same } : { part: p, label: 'part' as const, chars: others() };
    })
    .filter((f) => f.chars.length > 0);

  return (
    <div className="breakdown">
      {showChar && (
        <div className="breakdown-head">
          <span className="han">{info.char}</span>
          <span className="small muted">{reading}</span>
        </div>
      )}
      {text && <p className="breakdown-text">{text}</p>}
      {parts.length > 0 && (
        <div className="parts">
          {parts.map((p, i) => (
            <button key={i} className={`part role-${p.role}`} onClick={() => go({ name: 'word', id: p.char })}>
              <span className="han part-char">{p.char}</span>
              <span className="part-role">{ROLE_LABEL[p.role]}</span>
              {p.pinyin && <span className="part-pinyin">{p.pinyin}</span>}
              {p.meaning && <span className="part-meaning">{p.meaning}</span>}
            </button>
          ))}
        </div>
      )}
      {sound && soundReading && reading && (
        <p className="small" style={{ marginTop: 8 }}>
          <span className="han">{sound.char}</span> {soundReading} → <span className="han">{info.char}</span> {reading}:{' '}
          {SOUND_TEXT[soundMatch(reading, soundReading)]}
        </p>
      )}
      {families.map(({ part, label, chars }) => (
        <div key={part.char} className="family">
          <span className="small muted">
            {label === 'sound' ? 'Same sound part' : label === 'meaning' ? 'Same meaning part' : 'Also uses'}{' '}
            <span className="han">{part.char}</span>:
          </span>
          <div className="row wrap" style={{ gap: 6 }}>
            {chars.map((c) => (
              <button
                key={c}
                className={`pill han family-char${studied.has(c) ? ' accent' : ''}`}
                style={{ border: 0 }}
                onClick={() => go({ name: 'word', id: c })}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
