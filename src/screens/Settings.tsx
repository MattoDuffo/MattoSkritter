import { useEffect, useRef, useState } from 'react';
import { Seg, Toggle, TopBar, useToast } from '../components/common';
import { isPersisted, lastBackupAt, requestPersistence, restoreBackup, saveBackupFile } from '../lib/backup';
import { db, PARTS, PART_LABEL } from '../lib/db';
import { DEFAULT_SETTINGS, useSettings } from '../lib/settings';
import { canSpeak, listVoices, speak, SYSTEM_VOICE } from '../lib/audio';
import { go } from '../router';

function shuffleText(days: number) {
  if (days <= 0) return 'off (strict due order)';
  if (days < 1) return `up to ${Math.round(days * 24)} hours`;
  return `up to ${days} day${days === 1 ? '' : 's'}`;
}

// slider stops for the interval bounds
const MIN_STOPS = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440]; // minutes
const LEECH_STOPS = [0, 3, 4, 5, 6, 7, 8, 10, 12, 15]; // lapses, 0 = off
const MAX_STOPS = [7, 14, 30, 60, 90, 120, 180, 270, 365, 545, 730, 1095, 1825, 3650]; // days
const nearest = (stops: number[], v: number) =>
  stops.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(stops[best] - v) ? i : best), 0);
function minutesText(m: number) {
  return m < 60 ? `${m} min` : m < 1440 ? `${m / 60} hour${m === 60 ? '' : 's'}` : '1 day';
}
function daysText(d: number) {
  if (d < 30) return `${d / 7} week${d === 7 ? '' : 's'}`;
  if (d < 365) return `${Math.round(d / 30)} month${d < 60 ? '' : 's'}`;
  const y = Math.round((d / 365) * 2) / 2;
  return `${y} year${y === 1 ? '' : 's'}`;
}

function VoicePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [voices, setVoices] = useState(listVoices);
  useEffect(() => {
    const refresh = () => setVoices(listVoices());
    speechSynthesis.addEventListener?.('voiceschanged', refresh);
    const t = setTimeout(refresh, 500); // iOS may fill the list late without an event
    return () => {
      speechSynthesis.removeEventListener?.('voiceschanged', refresh);
      clearTimeout(t);
    };
  }, []);
  const all = [...voices.chinese, ...voices.other];
  const listed = !value || value === SYSTEM_VOICE || all.some((v) => v.voiceURI === value);
  return (
    <label className="field">
      <span>Voice</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <select style={{ flex: 1, minWidth: 0 }} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Automatic</option>
          <option value={SYSTEM_VOICE}>iOS default (Read &amp; Speak setting)</option>
          <optgroup label="Chinese">
            {voices.chinese.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </optgroup>
          {voices.other.length > 0 && (
            <optgroup label="Other languages">
              {voices.other.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </optgroup>
          )}
          {!listed && <option value={value}>{value} (not available)</option>}
        </select>
        <button type="button" className="btn" onClick={() => speak('你好，我们开始学习吧。')}>
          Test
        </button>
      </div>
      <div className="small muted">
        {all.length} voice{all.length === 1 ? '' : 's'} available. Automatic uses a Premium or Enhanced voice if one is listed, otherwise the voice chosen in iOS Settings › Accessibility › Read &amp; Speak ›
        Voices › Chinese. Close and reopen the app after downloading a new voice.
      </div>
    </label>
  );
}

export function Settings() {
  const [s, update] = useSettings();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [lastBackup, setLastBackup] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [toast, showToast] = useToast();

  useEffect(() => {
    isPersisted().then(setPersisted);
    lastBackupAt().then(setLastBackup);
  }, []);

  if (!s) return <div className="loading">Loading…</div>;

  return (
    <div className="screen">
      <TopBar title="Settings" />

      <div className="card">
        <h2>Reviews</h2>
        <label className="field">
          <span>Maximum reviews per day: {s.maxReviewsPerDay}</span>
          <input type="range" min={20} max={500} step={10} value={s.maxReviewsPerDay} onChange={(e) => update({ maxReviewsPerDay: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Daily goal: {s.dailyGoalMinutes} minutes</span>
          <input type="range" min={5} max={90} step={5} value={s.dailyGoalMinutes} onChange={(e) => update({ dailyGoalMinutes: Number(e.target.value) })} />
        </label>
        <h3>Parts to study</h3>
        {PARTS.map((p) => (
          <Toggle key={p} label={PART_LABEL[p]} checked={s.parts[p]} onChange={(v) => update({ parts: { ...s.parts, [p]: v } })} />
        ))}
        <Toggle
          label="Study characters inside words"
          sub="健身房 also adds writing reviews for 健, 身 and 房"
          checked={s.charItems}
          onChange={(v) => update({ charItems: v })}
        />
        <label className="field" style={{ marginTop: 12 }}>
          <span>Shuffle cards: {shuffleText(s.shuffleDays)}</span>
          <input type="range" min={0} max={3} step={0.25} value={s.shuffleDays} onChange={(e) => update({ shuffleDays: Number(e.target.value) })} />
          <div className="small muted">
            Mixes up the order of due cards and spreads review dates by up to this much, so a word's reading, writing and meaning cards don't
            keep coming together.
          </div>
        </label>
        <h3>Intervals</h3>
        <label className="field">
          <span>Shortest interval: {minutesText(s.minIntervalMinutes)}</span>
          <input
            type="range"
            min={0}
            max={MIN_STOPS.length - 1}
            value={nearest(MIN_STOPS, s.minIntervalMinutes)}
            onChange={(e) => update({ minIntervalMinutes: MIN_STOPS[Number(e.target.value)] })}
          />
          <div className="small muted">How long a new or just-relearned card waits before it comes back.</div>
        </label>
        <label className="field">
          <span>Longest interval: {daysText(s.maxIntervalDays)}</span>
          <input
            type="range"
            min={0}
            max={MAX_STOPS.length - 1}
            value={nearest(MAX_STOPS, s.maxIntervalDays)}
            onChange={(e) => update({ maxIntervalDays: MAX_STOPS[Number(e.target.value)] })}
          />
          <div className="small muted">No card waits longer than this, however well you know it.</div>
        </label>
        <label className="field">
          <span>Target recall: {Math.round(s.targetRecall * 100)}%</span>
          <input type="range" min={0.8} max={0.97} step={0.01} value={s.targetRecall} onChange={(e) => update({ targetRecall: Number(e.target.value) })} />
          <div className="small muted">
            How sure the app wants to be that you still remember a card when it comes back. Higher means shorter intervals and more reviews;
            at 95% a card takes about 9 “Got it” answers to reach a year.
          </div>
        </label>
        <label className="field">
          <span>Leech after: {s.leechLapses ? `${s.leechLapses} lapses` : 'off'}</span>
          <input
            type="range"
            min={0}
            max={LEECH_STOPS.length - 1}
            value={nearest(LEECH_STOPS, s.leechLapses)}
            onChange={(e) => update({ leechLapses: LEECH_STOPS[Number(e.target.value)] })}
          />
          <div className="small muted">
            A lapse is forgetting a card you had learned. A card forgotten this often is a leech: the app stops to help you
            with it (breakdown, mnemonic, reset or ban) and lists it under Leeches.
          </div>
        </label>
        <Toggle label="Auto-advance after “Got it”" sub="Moves on after about 1 second" checked={s.autoAdvance} onChange={(v) => update({ autoAdvance: v })} />
        <Toggle label="Play audio automatically" checked={s.autoplayAudio} onChange={(v) => update({ autoplayAudio: v })} />
        <Toggle
          label="Example sentences while studying"
          sub="On answers and new words; on writing cards, tap Example"
          checked={s.exampleSentences}
          onChange={(v) => update({ exampleSentences: v })}
        />
        {canSpeak() && <VoicePicker value={s.voice} onChange={(v) => update({ voice: v })} />}
      </div>

      <div className="card">
        <h2>Writing</h2>
        <label className="field">
          <span>Stroke matching: {s.leniency <= 1.2 ? 'strict' : s.leniency <= 2 ? 'normal (finger)' : 'forgiving'} ({s.leniency.toFixed(1)})</span>
          <input type="range" min={0.6} max={3} step={0.1} value={s.leniency} onChange={(e) => update({ leniency: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Flash a hint after {s.hintAfterMisses} wrong attempt{s.hintAfterMisses === 1 ? '' : 's'}</span>
          <input type="range" min={1} max={5} value={s.hintAfterMisses} onChange={(e) => update({ hintAfterMisses: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Draw the stroke for you after {s.drawAfterMisses} wrong attempts</span>
          <input type="range" min={2} max={8} value={s.drawAfterMisses} onChange={(e) => update({ drawAfterMisses: Number(e.target.value) })} />
        </label>
        <h3>Grid</h3>
        <Seg
          value={s.grid}
          onChange={(v) => update({ grid: v })}
          options={[
            { value: 'mi', label: '米 grid' },
            { value: 'tian', label: '田 grid' },
            { value: 'none', label: 'None' },
          ]}
        />
      </div>

      <div className="card">
        <h2>Appearance</h2>
        <Seg
          value={s.theme}
          onChange={(v) => update({ theme: v })}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
        <label className="field" style={{ marginTop: 12 }}>
          <span>New day starts at {s.dayStartHour}:00</span>
          <input type="range" min={0} max={8} value={s.dayStartHour} onChange={(e) => update({ dayStartHour: Number(e.target.value) })} />
        </label>
      </div>

      <div className="card">
        <h2>Backup</h2>
        <p className="small muted">
          Last backup: {lastBackup ? new Date(lastBackup).toLocaleString() : 'never'}. Storage{' '}
          {persisted === null ? 'persistence unknown' : persisted ? 'is protected from automatic clean-up ✓' : 'may be cleared by Safari if unused for weeks'}.
        </p>
        <div className="stack">
          <button
            className="btn primary block"
            onClick={async () => {
              const r = await saveBackupFile();
              if (r !== 'cancelled') {
                setLastBackup(Date.now());
                showToast('Backup saved');
              }
            }}
          >
            Back up now (save to Files / iCloud)
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!confirm('Restore this backup? Everything currently in the app will be replaced.')) return;
              try {
                await restoreBackup(await f.text());
                showToast('Backup restored');
                setTimeout(() => location.reload(), 600);
              } catch (err) {
                showToast(`Restore failed: ${(err as Error).message}`);
              }
            }}
          />
          <button className="btn block" onClick={() => fileRef.current?.click()}>
            Restore from backup file…
          </button>
          {!persisted && (
            <button
              className="btn block"
              onClick={async () => {
                const r = await requestPersistence();
                setPersisted(r);
                showToast(r ? 'Storage protected' : 'Safari declined — add the app to your Home Screen first');
              }}
            >
              Protect storage
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <h2>Data</h2>
        <div className="stack">
          <button className="btn block" onClick={() => go({ name: 'welcome' })}>
            Re-run Skritter import
          </button>
          <button className="btn block" onClick={() => update({ ...DEFAULT_SETTINGS, sessionSize: s.sessionSize })}>
            Reset settings to defaults
          </button>
          <button
            className="btn danger block"
            onClick={async () => {
              if (!confirm('Erase ALL words, lists and progress? Make a backup first!')) return;
              if (!confirm('Really erase everything?')) return;
              await db.delete();
              location.hash = '#/';
              location.reload();
            }}
          >
            Erase everything
          </button>
        </div>
      </div>
      <p className="small muted center">
        MattoSkritter · Dictionary: CC-CEDICT (CC BY-SA 4.0) · Strokes: Make Me a Hanzi / Hanzi Writer (Arphic PL) · Character breakdowns: Make Me a Hanzi (LGPL) · Example sentences: Tatoeba (CC BY 2.0 FR)
      </p>
      {toast}
    </div>
  );
}
