import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/icons';
import { Pinyin } from '../components/common';
import { speak } from '../lib/audio';
import { db, type Word } from '../lib/db';
import { loadDict, mergedEntry } from '../lib/dict';
import { toMarks } from '../lib/pinyin';
import { loadLevelInput, wordLevels } from '../lib/proficiency';
import { readingOrder, readingPool, readingWords, type ReadingSentence } from '../lib/reading';
import { loadSentences, sentenceRows, sentenceText } from '../lib/sentences';
import { getKV, setKV, useSettings } from '../lib/settings';
import { go } from '../router';

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
const SEEN_KEY = 'readingSeen';
const SEEN_MAX = 400;

/**
 * Reading practice: sentences built from your Learned and Easy words, one at a time. Read it,
 * then check yourself with pinyin, audio and the translation. Nothing is graded or scheduled.
 */
export function Reading() {
  const [s, update] = useSettings();
  const [known, setKnown] = useState<Set<string> | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [seen, setSeen] = useState<number[] | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([loadSentences(), loadLevelInput(), getKV<number[]>(SEEN_KEY, [])])
      .then(([, input, seenIds]) => {
        if (!live) return;
        setKnown(readingWords(wordLevels(input)));
        setSeen(seenIds);
        setReady(true);
      })
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  const allowNew = s?.readingNewWords ?? 0;
  // the order is fixed when the run starts (or the new-word setting changes), not on every answer
  const order = useMemo(
    () => (ready && known && seen ? readingOrder(readingPool(sentenceRows(), known, allowNew), seen) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, known, allowNew],
  );

  return (
    <div className="session reading">
      <div className="session-top">
        <button className="icon-btn" onClick={() => go({ name: 'home' })} aria-label="Close">
          <Icon.close />
        </button>
        <span className="grow" style={{ fontWeight: 600 }}>
          Reading practice
        </span>
      </div>
      {error && <p className="muted">The example sentences couldn't be loaded. Check your connection and try again.</p>}
      {!error && (!order || !known || !s) && <div className="loading">Finding sentences you can read…</div>}
      {order && known && s && (
        <Run
          key={allowNew}
          order={order}
          knownCount={known.size}
          allowNew={allowNew}
          onAllowNew={(v) => update({ readingNewWords: v })}
          onSeen={(id) => {
            setSeen((old) => {
              const next = [...(old ?? []).filter((x) => x !== id), id].slice(-SEEN_MAX);
              void setKV(SEEN_KEY, next);
              return next;
            });
          }}
        />
      )}
    </div>
  );
}

function Run({
  order,
  knownCount,
  allowNew,
  onAllowNew,
  onSeen,
}: {
  order: ReadingSentence[];
  knownCount: number;
  allowNew: number;
  onAllowNew: (v: number) => void;
  onSeen: (id: number) => void;
}) {
  const [idx, setIdx] = useState(0);
  const [pinyin, setPinyin] = useState(false);
  const [english, setEnglish] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const cur = order[idx];

  useEffect(() => {
    setPinyin(false);
    setEnglish(false);
    setPicked(null);
    if (cur) onSeen(cur.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  const toggle = (
    <div className="reading-mode">
      <button className={`pill${allowNew === 0 ? ' accent' : ''}`} onClick={() => onAllowNew(0)} aria-pressed={allowNew === 0}>
        Known words only
      </button>
      <button className={`pill${allowNew === 1 ? ' accent' : ''}`} onClick={() => onAllowNew(1)} aria-pressed={allowNew === 1}>
        Allow 1 new word
      </button>
    </div>
  );

  if (!cur) {
    return (
      <div className="reveal-area">
        {toggle}
        <h2>No sentences yet</h2>
        <p className="muted">
          {knownCount < 2
            ? 'Reading practice uses the words at the Learned and Easy levels (green and blue on the Progress chart). Keep reviewing and they will come.'
            : `None of the example sentences is made only of your ${knownCount} Learned and Easy words yet.`}
          {allowNew === 0 && knownCount >= 2 && ' Try allowing one new word per sentence.'}
        </p>
      </div>
    );
  }

  const tokens = cur.sentence.tokens;
  return (
    <>
      {toggle}
      <p className="small muted center" style={{ margin: '0 0 8px' }}>
        From your {knownCount} Learned and Easy words · {order.length} sentence{order.length === 1 ? '' : 's'} · {idx + 1} read
      </p>
      <div className="reading-card">
        <div className={`reading-zh han ${pinyin ? 'with-pinyin' : ''}`}>
          {tokens.map((t, i) => {
            const han = HAN.test(t);
            const cls = `tok${han ? ' tappable' : ''}${cur.unknown.has(i) ? ' new-word' : ''}${picked === i ? ' picked' : ''}`;
            return (
              <ruby key={i} className={cls} onClick={han ? () => setPicked(picked === i ? null : i) : undefined}>
                {t}
                <rt>{pinyin && han ? toMarks(cur.sentence.pinyin[i] ?? '') : ''}</rt>
              </ruby>
            );
          })}
        </div>
        {picked !== null && <WordInfo word={tokens[picked]} reading={cur.sentence.pinyin[picked]} isNew={cur.unknown.has(picked)} />}
        {english && <div className="reading-en">{cur.sentence.en}</div>}
        {cur.unknown.size > 0 && !english && picked === null && (
          <p className="small muted" style={{ margin: '10px 0 0' }}>
            The underlined word is new to you: tap it to see what it means.
          </p>
        )}
      </div>
      <div className="row" style={{ justifyContent: 'center', gap: 10, margin: '14px 0' }}>
        <button className={`btn${pinyin ? ' on' : ''}`} onClick={() => setPinyin(!pinyin)} aria-pressed={pinyin}>
          Pinyin
        </button>
        <button className="icon-btn" onClick={() => speak(sentenceText(cur.sentence))} aria-label="Play sentence">
          <Icon.sound />
        </button>
        <button className={`btn${english ? ' on' : ''}`} onClick={() => setEnglish(!english)} aria-pressed={english}>
          Translation
        </button>
      </div>
      <p className="small muted center" style={{ margin: 0 }}>
        Tap a word to see its meaning. Nothing here is graded.
      </p>
      <div className="row" style={{ marginTop: 'auto', gap: 10 }}>
        <button className="btn big" disabled={idx === 0} onClick={() => setIdx(idx - 1)} style={{ flex: 1 }}>
          Back
        </button>
        <button className="btn primary big" onClick={() => setIdx((idx + 1) % order.length)} style={{ flex: 2 }}>
          Next sentence
        </button>
      </div>
    </>
  );
}

/** The tapped word: reading and meaning, from your collection or the dictionary. */
function WordInfo({ word, reading, isNew }: { word: string; reading?: string; isNew: boolean }) {
  const [info, setInfo] = useState<{ pinyin: string; def: string } | null>(null);
  useEffect(() => {
    let live = true;
    setInfo(null);
    (async () => {
      const w: Word | undefined = await db.words.get(word);
      if (w) {
        if (live) setInfo({ pinyin: w.pinyin, def: w.def });
        return;
      }
      await loadDict().catch(() => undefined);
      const e = mergedEntry(word);
      if (live) setInfo({ pinyin: reading ?? e?.pinyin ?? '', def: e?.def ?? '' });
    })();
    return () => {
      live = false;
    };
  }, [word, reading]);
  return (
    <button className="reading-word" onClick={() => go({ name: 'word', id: word })}>
      <span className="han reading-word-han">{word}</span>
      <span className="grow">
        {info?.pinyin && (
          <span className="small">
            <Pinyin value={info.pinyin} />
          </span>
        )}
        {info?.def && <span className="small muted reading-word-def">{info.def}</span>}
        {isNew && <span className="small new-word-label">New word</span>}
      </span>
      <span className="chev">›</span>
    </button>
  );
}
