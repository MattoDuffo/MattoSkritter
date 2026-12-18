import { useEffect, useState } from 'react';
import { BarChart } from '../components/BarChart';
import { LevelChart } from '../components/LevelChart';
import { Pinyin, TopBar } from '../components/common';
import { db, PARTS, PART_LABEL, type Word } from '../lib/db';
import { useSettings } from '../lib/settings';
import { go } from '../router';
import { computeStats, dueOnDay, type DueWord, type Stats as S } from '../lib/stats';
import { loadLevelInput, type LevelInput } from '../lib/proficiency';

export function Stats() {
  const [s] = useSettings();
  const [st, setSt] = useState<S | null>(null);
  const [lv, setLv] = useState<LevelInput | null>(null);
  // Upcoming reviews: the tapped day and the words due on it
  const [day, setDay] = useState<number | null>(null);
  const [dueWords, setDueWords] = useState<{ list: DueWord[]; words: Map<string, Word> } | null>(null);
  useEffect(() => {
    if (day === null || !s) {
      setDueWords(null);
      return;
    }
    let live = true;
    (async () => {
      const list = dueOnDay(await db.items.toArray(), s, day);
      const words = new Map(((await db.words.bulkGet(list.map((w) => w.wordId))).filter(Boolean) as Word[]).map((w) => [w.id, w]));
      if (live) setDueWords({ list, words });
    })();
    return () => {
      live = false;
    };
  }, [day, s]);
  useEffect(() => {
    if (s) computeStats(s).then(setSt);
  }, [s]);
  useEffect(() => {
    loadLevelInput().then(setLv);
  }, []);
  if (!st || !s) return <div className="loading">Loading…</div>;
  const level = (n: number) => (n === 0 ? '' : n < 20 ? 'h1' : n < 50 ? 'h2' : n < 100 ? 'h3' : 'h4');
  return (
    <div className="screen">
      <TopBar title="Progress" />
      <div className="stat-row">
        <button className="stat" onClick={() => go({ name: 'stat', kind: 'reviews' })}>
          <b>{st.today.reviews}</b>
          <span>reviews today</span>
        </button>
        <button className="stat" onClick={() => go({ name: 'stat', kind: 'time' })}>
          <b>{Math.round(st.today.minutes)}</b>
          <span>min today</span>
        </button>
        <button className="stat" onClick={() => go({ name: 'stat', kind: 'streak' })}>
          <b>{st.streak}</b>
          <span>day streak</span>
        </button>
      </div>
      <div className="stat-row" style={{ marginTop: 8, marginBottom: 12 }}>
        <button className="stat" onClick={() => go({ name: 'stat', kind: 'words' })}>
          <b>{st.wordsStudied}</b>
          <span>words studied</span>
        </button>
        <button className="stat" onClick={() => go({ name: 'stat', kind: 'chars' })}>
          <b>{st.charsStudied}</b>
          <span>characters</span>
        </button>
        <button className="stat" onClick={() => go({ name: 'stat', kind: 'total' })}>
          <b>{Math.round(st.totalMinutes / 60)}h</b>
          <span>total time</span>
        </button>
      </div>

      <div className="card">
        <h2>Daily goal</h2>
        <div className="small muted">
          {Math.round(st.today.minutes)} of {s.dailyGoalMinutes} minutes
        </div>
        <div className="goal-bar" style={{ marginTop: 6 }}>
          <div style={{ width: `${Math.min(100, (100 * st.today.minutes) / Math.max(1, s.dailyGoalMinutes))}%` }} />
        </div>
      </div>

      <div className="card">
        <h2>Words by level</h2>
        {lv ? <LevelChart input={lv} /> : <div className="small muted">Loading…</div>}
        <details className="small muted" style={{ marginTop: 6 }}>
          <summary>How levels are worked out</summary>
          <p>
            Each word's level comes from its whole review history (all its parts), not just the last grade. Every word has a
            <i> strength</i>, about how many days you can go without forgetting it: a good grade after a break makes it grow
            (more for “Too easy”, less for “So-so”), “Forgot” cuts it to a quarter. It also has an <i>ease</i>, an average of
            your grades in which recent ones count most.
          </p>
          <p>
            <b>Not learned</b>: not studied yet (waiting in an active list), or not yet remembered across a day.{' '}
            <b>Very difficult</b>: forgotten more often than not. <b>Difficult</b>: shaky grades, or strength under a week.{' '}
            <b>Easy</b>: strength of a month or more with mostly “Too easy”, or three months with mostly “Got it”.{' '}
            <b>Learned</b>: everything in between. Tap a curve to see its value at that time; tap a level to hide or show it.
          </p>
        </details>
      </div>

      <div className="card">
        <h2>Upcoming reviews</h2>
        <BarChart
          bars={st.forecast.map((f, i) => ({
            value: f.count,
            l1: i === 0 ? 'Now' : f.label.slice(0, 2),
            l2: f.day === 1 ? f.month : String(f.day),
            mark: f.day === 1,
          }))}
          selected={day}
          onSelect={(i) => setDay(day === i ? null : i)}
        />
        {day === null ? (
          <p className="small muted" style={{ margin: '6px 0 0' }}>
            Tap a day to see the words due.
          </p>
        ) : (
          <DueList
            title={day === 0 ? 'Today (and overdue)' : `${st.forecast[day].label} ${st.forecast[day].day} ${st.forecast[day].month}`}
            due={dueWords}
          />
        )}
      </div>

      <div className="card">
        <h2>Accuracy (last 30 days)</h2>
        {PARTS.map((p) => {
          const a = st.accuracy[p];
          const pct = a.total ? Math.round((100 * a.correct) / a.total) : null;
          return (
            <div className="acc-row" key={p}>
              <span>{PART_LABEL[p]}</span>
              <div className="goal-bar">
                <div style={{ width: `${pct ?? 0}%` }} />
              </div>
              <span className="small muted" style={{ width: 70, textAlign: 'right' }}>
                {pct === null ? '—' : `${pct}% (${a.total})`}
              </span>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h2>Last 12 weeks</h2>
        <div className="heat">
          {st.heatmap.map((d) => (
            <div key={d.key} className={level(d.count)} title={`${d.key}: ${d.count}`} />
          ))}
        </div>
      </div>
      <p className="small muted center">
        {st.totalReviews} reviews in total · {st.bannedWords} banned word{st.bannedWords === 1 ? '' : 's'}
      </p>
    </div>
  );
}

/** The words with cards due on the tapped forecast day. */
function DueList({ title, due }: { title: string; due: { list: DueWord[]; words: Map<string, Word> } | null }) {
  if (!due) return <div className="small muted" style={{ marginTop: 10 }}>Loading…</div>;
  const cards = due.list.reduce((n, w) => n + w.parts.length, 0);
  return (
    <>
      <div className="due-day-head">
        <b>{title}</b>
        <span className="small muted">
          {cards} card{cards === 1 ? '' : 's'} · {due.list.length} word{due.list.length === 1 ? '' : 's'}
        </span>
      </div>
      {due.list.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          Nothing due that day.
        </p>
      ) : (
        <div className="list" style={{ margin: 0 }}>
          {due.list.map((d) => {
            const w = due.words.get(d.wordId);
            return (
              <button key={d.wordId} className="list-item" onClick={() => go({ name: 'word', id: d.wordId })}>
                <span className="han">{d.wordId}</span>
                <div className="grow">
                  {w && (
                    <div className="small">
                      <Pinyin value={w.pinyin} />
                    </div>
                  )}
                  {w && <div className="small muted ellipsis">{w.def}</div>}
                  <div className="small due-parts">
                    {d.parts.map((p) => PART_LABEL[p]).join(' · ')}
                    {d.charOf && ` (in ${d.charOf})`}
                  </div>
                </div>
                <span className="chev">›</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
