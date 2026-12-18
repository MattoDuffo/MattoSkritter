import { useEffect, useState } from 'react';
import { Icon } from '../components/icons';
import { db } from '../lib/db';
import { lastBackupAt, saveBackupFile } from '../lib/backup';
import { studyStatus, type StudyStatus } from '../lib/queue';
import { dayStart, getKV, useSettings } from '../lib/settings';
import { computeStats, type Stats } from '../lib/stats';
import { go } from '../router';
import { installBuiltinLists } from '../lib/builtin';
import { TopBar, useToast } from '../components/common';
import { versionLabel } from '../version';

const WEEK = 7 * 86_400_000;

export function Home() {
  const [s, update] = useSettings();
  const [status, setStatus] = useState<StudyStatus | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [backupDue, setBackupDue] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [toast, showToast] = useToast();

  useEffect(() => {
    (async () => {
      const lists = await db.lists.count();
      const onboarded = await getKV('onboarded', false);
      if (!lists && !onboarded) go({ name: 'welcome' }, true);
      else {
        // built-in lists (HSK 1, HSK 2) are added once
        const added = await installBuiltinLists();
        if (added.length) {
          showToast(`Added list${added.length > 1 ? 's' : ''}: ${added.join(', ')}`);
          setRefresh((n) => n + 1);
        }
      }
    })();
  }, []);

  useEffect(() => {
    if (!s) return;
    studyStatus(s).then(setStatus);
    computeStats(s).then(setStats);
    (async () => {
      const last = await lastBackupAt();
      const anyReviews = (await db.reviews.count()) > 0;
      setBackupDue(anyReviews && (!last || Date.now() - last > WEEK));
    })();
  }, [s, refresh]);

  if (!s || !status) return <div className="loading">Loading…</div>;

  const goalPct = stats ? Math.min(100, (100 * stats.today.minutes) / Math.max(1, s.dailyGoalMinutes)) : 0;
  const newReason =
    status.newAvailable === 0
      ? 'No new words left in your active lists'
      : `${status.introducedToday} new word${status.introducedToday === 1 ? '' : 's'} learned today · ${status.newAvailable} left to learn`;

  return (
    <div className="screen">
      <TopBar
        title="MattoSkritter"
        right={
          <button className="icon-btn" onClick={() => go({ name: 'add' })} aria-label="Add word">
            <Icon.plus />
          </button>
        }
      />

      {backupDue && (
        <div className="banner">
          <span style={{ flex: 1 }}>No backup in the last 7 days. Back up now?</span>
          <button
            className="btn primary"
            onClick={async () => {
              const r = await saveBackupFile();
              if (r !== 'cancelled') setBackupDue(false);
            }}
          >
            Back up
          </button>
        </div>
      )}

      <div className="card">
        <div className="row">
          <div>
            <div className="hero-num">{status.due}</div>
            <div className="muted small">cards due now</div>
          </div>
          <div className="spacer" />
          <div style={{ textAlign: 'right' }}>
            <div className="small muted">Today</div>
            <div>
              <b>{status.reviewsToday}</b> / {s.maxReviewsPerDay} reviews
            </div>
          </div>
        </div>
        <p className="small" style={{ margin: '12px 0 4px' }}>
          {newReason}
        </p>
        {stats && (
          <>
            <div className="row small muted" style={{ marginTop: 10 }}>
              <span>
                Goal: {Math.round(stats.today.minutes)} / {s.dailyGoalMinutes} min
              </span>
              <span className="spacer" />
              <span>🔥 {stats.streak} day streak</span>
            </div>
            <div className="goal-bar" style={{ marginTop: 6 }}>
              <div style={{ width: `${goalPct}%` }} />
            </div>
          </>
        )}
      </div>

      <div className="card">
        <div className="row">
          <div>
            <b>Cards per session</b>
            <div className="small muted">Remembered for next time</div>
          </div>
          <div className="spacer" />
          <div className="stepper">
            <button onClick={() => update({ sessionSize: Math.max(5, s.sessionSize - 5) })} aria-label="Fewer">
              −
            </button>
            <b>{s.sessionSize}</b>
            <button onClick={() => update({ sessionSize: Math.min(300, s.sessionSize + 5) })} aria-label="More">
              +
            </button>
          </div>
        </div>
      </div>

      <div className="stack">
        <button className="btn primary big" onClick={() => go({ name: 'session' })}>
          Study
        </button>
        <button className="btn big" disabled={status.newAvailable === 0} onClick={() => go({ name: 'learn' })}>
          Learn new words
        </button>
        <button className="btn big" onClick={() => go({ name: 'read' })}>
          Reading practice
        </button>
      </div>

      {status.leeches > 0 && (
        <button className="list-item leech-link" onClick={() => go({ name: 'collection', kind: 'leeches' })}>
          <span className="pill leech-pill">Leech</span>
          <span className="grow">
            {status.leeches} word{status.leeches === 1 ? '' : 's'} you keep forgetting
          </span>
          <span className="chev">›</span>
        </button>
      )}

      {stats && (
        <div className="stat-row" style={{ marginTop: 16 }}>
          <button className="stat" onClick={() => go({ name: 'collection', kind: 'studied' })}>
            <b>{stats.wordsStudied}</b>
            <span>words studied</span>
          </button>
          <button className="stat" onClick={() => go({ name: 'collection', kind: 'chars' })}>
            <b>{stats.charsStudied}</b>
            <span>characters</span>
          </button>
          <button className="stat" onClick={() => go({ name: 'collection', kind: 'new' })}>
            <b>{stats.pendingNew}</b>
            <span>new words left</span>
          </button>
        </div>
      )}
      <p className="small muted center" style={{ marginTop: 16 }}>
        Day starts at {s.dayStartHour}:00 · {new Date(dayStart(Date.now(), s.dayStartHour)).toLocaleDateString()}
      </p>
      <p className="small muted center" style={{ marginTop: 4, fontSize: 11, opacity: 0.8 }}>
        {versionLabel()}
      </p>
      {toast}
    </div>
  );
}
