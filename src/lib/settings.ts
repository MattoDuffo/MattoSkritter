import { useEffect, useState } from 'react';
import { db, type Part } from './db';
import type { SchedOpts } from './srs';
import { setVoicePref } from './audio';

export interface Settings {
  sessionSize: number; // M1: remembered
  newPerDay: number;
  stubbornness: number; // M2: 0 eager .. 100 Skritter-strict
  maxReviewsPerDay: number;
  parts: Record<Part, boolean>;
  charItems: boolean; // characters inside words get their own writing item
  autoAdvance: boolean;
  theme: 'auto' | 'light' | 'dark';
  autoplayAudio: boolean;
  /** an example sentence on answers, new words and written words */
  exampleSentences: boolean;
  /** '' automatic, 'system' = iOS Read & Speak voice, or a voiceURI */
  voice: string;
  grid: 'mi' | 'tian' | 'none';
  leniency: number; // stroke matching leniency for Hanzi Writer
  hintAfterMisses: number;
  drawAfterMisses: number;
  dailyGoalMinutes: number;
  dayStartHour: number;
  /** randomness in card order and due times, in days (0 = strict order) */
  shuffleDays: number;
  /** shortest wait before a card comes back, in minutes */
  minIntervalMinutes: number;
  /** longest interval, in days */
  maxIntervalDays: number;
  /** recall probability aimed for when a card comes due (higher = shorter intervals) */
  targetRecall: number;
  /** a card becomes a leech after this many lapses (0 = never) */
  leechLapses: number;
  /** reading practice: how many words in a sentence may be ones you don't know yet (0 or 1) */
  readingNewWords: number;
}

export const DEFAULT_SETTINGS: Settings = {
  sessionSize: 30,
  newPerDay: 10,
  stubbornness: 50,
  maxReviewsPerDay: 100,
  parts: { write: true, tone: true, defn: true, read: true },
  charItems: true,
  autoAdvance: true,
  theme: 'auto',
  autoplayAudio: true,
  exampleSentences: true,
  voice: '',
  grid: 'mi',
  leniency: 1.8,
  hintAfterMisses: 2,
  drawAfterMisses: 3,
  dailyGoalMinutes: 15,
  dayStartHour: 4,
  shuffleDays: 1,
  minIntervalMinutes: 30,
  maxIntervalDays: 365,
  targetRecall: 0.95,
  leechLapses: 6,
  readingNewWords: 0,
};

/** The scheduling settings, as the scheduler takes them. */
export const schedOpts = (s: Settings): SchedOpts => ({
  shuffleDays: s.shuffleDays,
  minMinutes: s.minIntervalMinutes,
  maxDays: s.maxIntervalDays,
  retention: s.targetRecall,
});

let cache: Settings | null = null;
const listeners = new Set<(s: Settings) => void>();

export async function loadSettings(): Promise<Settings> {
  if (cache) return cache;
  const row = await db.kv.get('settings');
  const stored = { ...((row?.value ?? {}) as Partial<Settings>) };
  // 1.4 was the old default: move users who never touched it to the looser new default
  if (stored.leniency === 1.4) delete stored.leniency;
  cache = { ...DEFAULT_SETTINGS, ...stored, parts: { ...DEFAULT_SETTINGS.parts, ...(stored.parts ?? {}) } };
  setVoicePref(cache.voice);
  return cache;
}

export function resetSettingsCache() {
  cache = null;
}

/** Saved immediately on every change (M1). */
export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const cur = await loadSettings();
  cache = { ...cur, ...patch };
  setVoicePref(cache.voice);
  await db.kv.put({ key: 'settings', value: cache });
  listeners.forEach((l) => l(cache!));
  return cache;
}

export function useSettings(): [Settings | null, (p: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings | null>(cache);
  useEffect(() => {
    let alive = true;
    loadSettings().then((v) => alive && setS(v));
    const l = (v: Settings) => setS(v);
    listeners.add(l);
    return () => {
      alive = false;
      listeners.delete(l);
    };
  }, []);
  return [s, (p) => void updateSettings(p)];
}

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key);
  return (row?.value as T) ?? fallback;
}

export async function setKV(key: string, value: unknown) {
  await db.kv.put({ key, value });
}

/** Start of the current study day (default 4am local). */
export function dayStart(now: number, hour: number): number {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1);
  return d.getTime();
}

export function dayKey(ts: number, hour: number): string {
  const d = new Date(dayStart(ts, hour));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
