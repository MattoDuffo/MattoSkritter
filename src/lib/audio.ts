/**
 * Which voice to use: '' = automatic, SYSTEM_VOICE = never set one (iOS then uses the voice
 * chosen in Settings › Accessibility › Read & Speak), otherwise a voiceURI.
 */
export const SYSTEM_VOICE = 'system';
let voicePref = '';
export function setVoicePref(p: string) {
  voicePref = p;
}

type VoiceInfo = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI' | 'localService'>;

export function isMandarin(v: VoiceInfo) {
  return /^zh([-_](CN|Hans)|$)/i.test(v.lang) || /^cmn/i.test(v.lang);
}

/**
 * Rank a Mandarin voice: higher is better. iOS marks downloaded high-quality voices as
 * "Premium" / "Enhanced" in the name or voiceURI (e.g. com.apple.voice.premium.zh-CN.Han).
 */
export function voiceScore(v: VoiceInfo): number {
  const id = `${v.name} ${v.voiceURI}`.toLowerCase();
  let score = 0;
  if (/premium/.test(id)) score += 100;
  else if (/enhanced/.test(id)) score += 50;
  if (/\bhan\b/.test(id)) score += 20;
  else if (/tingting|ting-ting|xiaoxiao|yu-shu|lili/.test(id)) score += 10;
  if (/compact|eloquence/.test(id)) score -= 5;
  return score;
}

/**
 * The voice to set on an utterance, or null to leave it to the system.
 * Automatic: a Premium/Enhanced voice if the browser lists one. Otherwise set none: iOS often
 * doesn't list downloaded Premium voices to web apps, and setting a listed (compact) voice
 * would override the better one picked in iOS Settings, which a plain zh-CN utterance uses.
 */
export function chooseVoice<T extends VoiceInfo>(voices: T[], pref = ''): T | null {
  if (pref === SYSTEM_VOICE) return null;
  if (pref) {
    const v = voices.find((x) => x.voiceURI === pref);
    if (v) return v;
  }
  const zh = voices.filter(isMandarin);
  if (!zh.length) return null;
  const best = zh.reduce((b, v) => (voiceScore(v) > voiceScore(b) ? v : b));
  return voiceScore(best) >= 50 ? best : null;
}

const isChinese = (v: VoiceInfo) => v.lang.toLowerCase().startsWith('zh') || isMandarin(v) || /\bhan\b/i.test(v.name);

/** All voices the browser lists: Chinese ones (best first), then the rest. */
export function listVoices(): { chinese: SpeechSynthesisVoice[]; other: SpeechSynthesisVoice[] } {
  if (typeof speechSynthesis === 'undefined') return { chinese: [], other: [] };
  const all = speechSynthesis.getVoices();
  return {
    chinese: all.filter(isChinese).sort((a, b) => voiceScore(b) - voiceScore(a)),
    other: all.filter((v) => !isChinese(v)).sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name)),
  };
}

export function canSpeak() {
  return typeof speechSynthesis !== 'undefined';
}

let homophones: Record<string, string> | null = null;
let homLoading: Promise<void> | null = null;

/** Load the syllable -> common homophone map (see scripts/build-data.mjs). */
export function loadHomophones(): Promise<void> {
  if (!homLoading && typeof fetch !== 'undefined' && typeof document !== 'undefined') {
    homLoading = fetch(new URL('data/homophones.json', document.baseURI).href)
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => {
        homophones = m;
      })
      .catch(() => {
        homLoading = null;
      });
  }
  return homLoading ?? Promise.resolve();
}
loadHomophones();

export function setHomophones(m: Record<string, string>) {
  homophones = m;
}

/**
 * What to actually say. Text-to-speech guesses the reading of a lone character and often gets
 * rare ones and radicals wrong (亠 read as "shén" instead of "tóu"), or picks the wrong reading
 * of a polyphonic one (行). For a single character we say a common character that is always
 * pronounced exactly like the reading we want (亠 tou2 -> 投).
 */
export function speechText(text: string, pinyin?: string): string {
  const chars = [...text.trim()];
  if (chars.length !== 1 || !pinyin || !homophones) return text;
  const reading = pinyin
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/u:/g, 'v')
    .replace(/ü/g, 'v')
    .replace(/\s+/g, '');
  return homophones[reading] ?? text;
}

/** Speak Mandarin text with the device's text-to-speech voice. Pass the pinyin for correct readings. */
export function speak(text: string, pinyin?: string) {
  if (!canSpeak()) return;
  // Pick afresh each time: the list can load late or change after a voice is downloaded.
  const voice = chooseVoice(speechSynthesis.getVoices(), voicePref);
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(speechText(text, pinyin));
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? 'zh-CN';
  u.rate = 0.85;
  speechSynthesis.speak(u);
}
