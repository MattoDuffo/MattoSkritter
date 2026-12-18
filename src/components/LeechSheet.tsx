import { useState } from 'react';
import { mnemonicFromBreakdown } from '../lib/chars';
import { PART_LABEL, type Item, type Word } from '../lib/db';
import { hanChars } from '../lib/pinyin';
import { PartsLine, useCharsReady } from './Breakdown';
import { Pinyin, Sheet } from './common';
import { ExampleSentence } from './Examples';

/**
 * Shown when a card has just become a leech: what the word is made of, your mnemonic, and what
 * to do about it (keep going, start the word over, or ban it).
 */
export function LeechSheet({
  word,
  item,
  examples,
  onKeep,
  onReset,
  onBan,
}: {
  word: Word;
  item: Item;
  examples: boolean;
  /** `notes`: the mnemonic, if it was changed */
  onKeep: (notes?: string) => void;
  onReset: (notes?: string) => void;
  onBan: () => void;
}) {
  const charsReady = useCharsReady();
  const [notes, setNotes] = useState(word.notes ?? '');
  const changed = notes !== (word.notes ?? '') ? notes : undefined;
  const draft = charsReady ? mnemonicFromBreakdown(word.simp) : '';
  const chars = [...new Set(hanChars(word.simp))];
  return (
    <Sheet onClose={() => onKeep(changed)}>
      <div className="leech-sheet">
        <div className="leech-head">
          <span className="pill leech-pill">Leech</span>
          <span className="han leech-word">{word.simp}</span>
          <span>
            <Pinyin value={word.pinyin} />
          </span>
        </div>
        <p className="small" style={{ margin: '4px 0 8px' }}>
          You've forgotten its <b>{PART_LABEL[item.part].toLowerCase()}</b> card {item.card.lapses} times. A memory hook usually
          helps more than more repetition.
        </p>
        <div className="small muted">{word.def}</div>
        {charsReady && (
          <div className="leech-parts">
            {chars.map((c) => (
              <PartsLine key={c} char={c} showChar={chars.length > 1} />
            ))}
          </div>
        )}
        {examples && <ExampleSentence word={word.simp} />}
        <label className="field" style={{ marginTop: 10 }}>
          <span>Your mnemonic</span>
          <textarea value={notes} rows={3} placeholder="A story or picture that ties the parts to the meaning and sound…" onChange={(e) => setNotes(e.target.value)} />
        </label>
        {!notes.trim() && draft && (
          <button className="btn" style={{ marginBottom: 8 }} onClick={() => setNotes(draft)}>
            Start from breakdown
          </button>
        )}
        <button className="btn primary block" onClick={() => onKeep(changed)}>
          {changed ? 'Save and keep going' : 'Keep going'}
        </button>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <button className="btn grow" onClick={() => onReset(changed)}>
            Start word over
          </button>
          <button className="btn danger grow" onClick={onBan}>
            Ban word
          </button>
        </div>
      </div>
    </Sheet>
  );
}
