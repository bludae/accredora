/**
 * OCR Text Quality Filter (from scratch)
 * --------------------------------------
 * Tesseract OCR on posters, WhatsApp photos and decorative fonts often returns gibberish such as
 *   "\ hat =i] bie ꯗ od ഥ 2 J er യ | By 181 ] ... Together for a healthier, stigma-free society"
 * If that text reaches the template auto-fill, it turns into nonsense suggestions.
 *
 * This module scores every token as readable or not using simple character rules:
 *   - English words: letters only, with a vowel (or a short ALL-CAPS abbreviation like NSS, IQAC)
 *   - Malayalam words: Malayalam script only, with at least two letters
 *   - numbers, dates, times, e-mails and web addresses
 * Single stray letters, symbol clusters (=i], ©, »), mixed-script tokens and unknown scripts
 * count as noise.
 *
 * A line is kept when most of its tokens are readable. When a line is mostly noise, the longest
 * run of readable words is rescued if it is long enough to be a real phrase ("Together for a
 * healthier, stigma-free society"). Everything else is dropped.
 */

const MALAYALAM_TOKEN = /^[ഀ-ൿ‌‍]+$/;
/** Malayalam vowels, consonants and chillu letters (not signs or virama). */
const MALAYALAM_LETTER = /[അ-ഔക-ഺൺ-ൿ]/g;
const LATIN_WORD = /^[A-Za-z][A-Za-z'’-]*\.?$/;
const NUMBERISH = /^[₹#]?\d+([.,/:\-–]\d+)*(st|nd|rd|th|am|pm|hrs?|h|k|%)?$/i;
const COMMON_TWO_LETTER = new Set([
  'of', 'on', 'in', 'at', 'to', 'by', 'is', 'be', 'an', 'as', 'or', 'it', 'we', 'no', 'so', 'up',
  'my', 'us', 'do', 'go', 'he', 'me', 'am', 'pm', 'dr', 'mr', 'ms', 'st', 'if', 'vs', 'mt',
]);
/** Punctuation that is neither good nor bad (bullets, dashes, ampersands). */
const NEUTRAL = /^[-–—•·*&/,.:;()]+$/;
/** Leading/trailing punctuation stripped before judging a token. */
const EDGE_PUNCT = /^[("'“‘[]+|[)"'”’\].,;:!?]+$/g;

export type TokenVerdict = 'good' | 'bad' | 'neutral';

export function judgeToken(raw: string): TokenVerdict {
  if (!raw) return 'neutral';
  if (NEUTRAL.test(raw)) return 'neutral';
  const t = raw.replace(EDGE_PUNCT, '');
  if (!t) return 'bad';
  if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(t) || /^(https?:\/\/|www\.)\S+$/i.test(t)) return 'good';
  if (NUMBERISH.test(t)) return 'good';

  if (LATIN_WORD.test(t)) {
    const letters = t.replace(/[^A-Za-z]/g, '');
    if (letters.length === 1) return /^[aAI]$/.test(letters) ? 'good' : 'bad';
    const isCaps = letters === letters.toUpperCase();
    // Odd casing inside a short token ("iT", "bE") is typical OCR noise.
    if (letters.length <= 3 && /[a-z][A-Z]/.test(letters)) return 'bad';
    if (isCaps && letters.length <= 6) return 'good'; // NSS, IQAC, BCA, NAAC
    if (letters.length === 2) return COMMON_TWO_LETTER.has(letters.toLowerCase()) ? 'good' : 'bad';
    if (!/[aeiouyAEIOUY]/.test(letters)) return isCaps ? 'good' : 'bad';
    return 'good';
  }

  if (MALAYALAM_TOKEN.test(t)) {
    // One letter or a lone sign is noise; two-letter fragments are too ambiguous to count either
    // way (real short words exist, but OCR also produces them from decorations).
    const letters = (t.match(MALAYALAM_LETTER) || []).length;
    return letters >= 3 ? 'good' : letters === 2 ? 'neutral' : 'bad';
  }

  // Hyphenated or slash-joined English words ("stigma-free", "B.Com", "NSS/NCC")
  if (/^[A-Za-z0-9]+([-/.][A-Za-z0-9]+)+$/.test(t) && /[A-Za-z]{2,}/.test(t)) return 'good';

  return 'bad';
}

/** Share of judged (non-neutral) tokens that are readable, 0–1. Empty lines score 0. */
export function lineReadability(line: string): number {
  const tokens = line.split(/\s+/).filter(Boolean);
  let good = 0;
  let bad = 0;
  for (const tok of tokens) {
    const v = judgeToken(tok);
    if (v === 'good') good++;
    else if (v === 'bad') bad++;
  }
  return good + bad === 0 ? 0 : good / (good + bad);
}

/** Longest stretch of readable tokens in a noisy line, or '' if it has fewer than `minWords`. */
function longestReadableRun(line: string, minWords: number): string {
  const tokens = line.split(/\s+/).filter(Boolean);
  let best: string[] = [];
  let bestGood = 0;
  let current: string[] = [];
  let currentGood = 0;
  for (const tok of tokens) {
    const v = judgeToken(tok);
    if (v === 'bad') {
      if (currentGood > bestGood) {
        best = current;
        bestGood = currentGood;
      }
      current = [];
      currentGood = 0;
      continue;
    }
    current.push(tok);
    if (v === 'good') currentGood++;
  }
  if (currentGood > bestGood) {
    best = current;
    bestGood = currentGood;
  }
  // Drop a trailing stray single-letter word left by OCR ("society a").
  while (best.length > 0 && /^[a-z]$/i.test(best[best.length - 1]) && best[best.length - 1] !== 'I') {
    best = best.slice(0, -1);
    bestGood--;
  }
  return bestGood >= minWords ? best.join(' ') : '';
}

export interface CleanedText {
  text: string;
  keptLines: number;
  rescuedLines: number;
  droppedLines: number;
}

/**
 * Removes OCR gibberish. Readable lines are kept unchanged, so clean text from PDFs and Word
 * files passes through as it is.
 */
export function cleanExtractedText(text: string, minReadability = 0.65): CleanedText {
  const out: string[] = [];
  let keptLines = 0;
  let rescuedLines = 0;
  let droppedLines = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      out.push('');
      continue;
    }
    if (lineReadability(line) >= minReadability) {
      out.push(rawLine);
      keptLines++;
      continue;
    }
    const rescued = longestReadableRun(line, 4);
    if (rescued) {
      out.push(rescued);
      rescuedLines++;
    } else {
      droppedLines++;
    }
  }
  return {
    text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    keptLines,
    rescuedLines,
    droppedLines,
  };
}

/**
 * Checks a YYYY-MM-DD date against weekday names written in the same text ("Wednesday").
 * Returns 'match' or 'mismatch' when the text names exactly one weekday, otherwise 'unknown'.
 */
export function weekdayConsistency(isoDate: string, text: string): 'match' | 'mismatch' | 'unknown' {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 'unknown';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return 'unknown';
  const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const mentioned = new Set(
    (text.toLowerCase().match(/\b(sun|mon|tues|wednes|thurs|fri|satur)day\b/g) || []).map((x) => x)
  );
  if (mentioned.size !== 1) return 'unknown';
  return mentioned.has(names[d.getUTCDay()]) ? 'match' : 'mismatch';
}
