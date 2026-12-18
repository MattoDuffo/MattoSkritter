import { useEffect, useState } from 'react';
import { speak } from '../lib/audio';
import { db } from '../lib/db';
import { toMarks } from '../lib/pinyin';
import { highlightTokens, knownFrom, loadSentences, sentencesFor, sentencesLoaded, sentenceText, type Known, type Sentence } from '../lib/sentences';
import { go } from '../router';
import { Icon } from './icons';

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

let knownCache: Known | null = null;

/** Sentence data plus the words you know (to pick sentences you can read). Starts loading both. */
export function useExampleData(): Known | null {
  const [known, setKnown] = useState<Known | null>(sentencesLoaded() ? knownCache : null);
  useEffect(() => {
    let live = true;
    Promise.all([loadSentences(), db.words.toCollection().primaryKeys()])
      .then(([, ids]) => {
        knownCache = knownFrom(ids.map(String));
        if (live) setKnown(knownCache);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return known;
}

/** A sentence: Chinese (word highlighted, pinyin above each word when shown) and English. */
export function SentenceLine({
  sentence,
  word,
  pinyin,
  onTapWord,
  onTap,
}: {
  sentence: Sentence;
  word: string;
  pinyin: boolean;
  /** tap a word to open it (word page only) */
  onTapWord?: (w: string) => void;
  /** tap the Chinese (e.g. to show pinyin) */
  onTap?: () => void;
}) {
  const marks = highlightTokens(sentence, word);
  return (
    <div className="sentence">
      <div className="sentence-zh-row">
        <div className={`sentence-zh han ${pinyin ? 'with-pinyin' : ''}`} onClick={onTap} role={onTap ? 'button' : undefined}>
          {sentence.tokens.map((t, i) => {
            const han = HAN.test(t);
            const cls = `tok${marks[i] ? ' target' : ''}${han && onTapWord ? ' tappable' : ''}`;
            return (
              <ruby
                key={i}
                className={cls}
                onClick={
                  han && onTapWord
                    ? (e) => {
                        e.stopPropagation();
                        onTapWord(t);
                      }
                    : undefined
                }
              >
                {t}
                <rt>{pinyin && han ? toMarks(sentence.pinyin[i] ?? '') : ''}</rt>
              </ruby>
            );
          })}
        </div>
        <button
          className="icon-btn small-icon"
          onClick={(e) => {
            e.stopPropagation();
            speak(sentenceText(sentence));
          }}
          aria-label="Play sentence"
        >
          <Icon.sound />
        </button>
      </div>
      <div className="sentence-en">{sentence.en}</div>
    </div>
  );
}

/** Word page: a few example sentences, easiest for you first, with More for the rest. */
export function ExamplesCard({ word }: { word: string }) {
  const known = useExampleData();
  const [pinyin, setPinyin] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [word]);
  if (!known) return null;
  const all = sentencesFor(word, known, 10);
  if (!all.length) return null;
  const list = more ? all : all.slice(0, 3);
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>Examples</h2>
        <button className="pill" style={{ border: 0, cursor: 'pointer' }} onClick={() => setPinyin(!pinyin)} aria-pressed={pinyin}>
          {pinyin ? 'Hide pinyin' : 'Show pinyin'}
        </button>
      </div>
      {list.map((s, i) => (
        <SentenceLine key={i} sentence={s} word={word} pinyin={pinyin} onTapWord={(w) => w !== word && go({ name: 'word', id: w })} />
      ))}
      {all.length > 3 && (
        <button className="btn ghost block" onClick={() => setMore(!more)}>
          {more ? 'Fewer' : `More (${all.length - 3})`}
        </button>
      )}
      <p className="small muted" style={{ margin: '6px 0 0' }}>
        Sentences from Tatoeba (CC BY 2.0 FR). Tap a word to look it up.
      </p>
    </div>
  );
}

/** Study cards: the easiest example sentence for the word; tap it for pinyin. */
export function ExampleSentence({ word }: { word: string }) {
  const known = useExampleData();
  const [pinyin, setPinyin] = useState(false);
  useEffect(() => setPinyin(false), [word]);
  if (!known) return null;
  const s = sentencesFor(word, known, 1)[0];
  if (!s) return null;
  return (
    <div className="example-one">
      <SentenceLine sentence={s} word={word} pinyin={pinyin} onTap={() => setPinyin(!pinyin)} />
    </div>
  );
}
