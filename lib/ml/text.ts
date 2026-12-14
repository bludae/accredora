/**
 * Text Preprocessing Pipeline (from scratch):
 * 1. Unicode-aware normalization and tokenization
 * 2. Stop-word removal (English + common transliterated Malayalam function words)
 * 3. Classic Porter Stemmer (1980) Steps 1a through 5b
 *
 * All functions are pure and deterministic with zero external NLP packages.
 */

export const STOP_WORDS: ReadonlySet<string> = new Set([
  // Standard English stop words
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and',
  'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below',
  'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing',
  'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how',
  'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more', 'most',
  'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or',
  'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should',
  'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves',
  'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under',
  'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while',
  'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours', 'yourself',
  'also', 'per', 'etc', 'via', 'held', 'dated', 'date', 'mr', 'ms', 'mrs', 'dr', 'prof', 'fr',
  // Common transliterated Malayalam function words
  'aanu', 'aayi', 'ulla', 'ninnu', 'koodi', 'oru', 'ee', 'athu', 'ithu', 'ennu',
  'enna', 'vendiyulla', 'cheythu', 'cheyyunnu', 'pankedu', 'udghadanam', 'bhaagamayi',
]);

// --- Porter Stemmer (Martin Porter, 1980) ---

function isConsonant(word: string, i: number): boolean {
  const ch = word[i];
  if (ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o' || ch === 'u') return false;
  if (ch === 'y') {
    return i === 0 ? true : !isConsonant(word, i - 1);
  }
  return true;
}

/**
 * Measure m: number of VC (vowel-consonant) sequences in the word stem.
 */
function measure(word: string): number {
  let m = 0;
  let i = 0;
  const n = word.length;
  // Skip leading consonants
  while (i < n && isConsonant(word, i)) i++;
  while (i < n) {
    // Vowel sequence
    while (i < n && !isConsonant(word, i)) i++;
    if (i >= n) break;
    // Consonant sequence
    while (i < n && isConsonant(word, i)) i++;
    m++;
  }
  return m;
}

function containsVowel(word: string): boolean {
  for (let i = 0; i < word.length; i++) {
    if (!isConsonant(word, i)) return true;
  }
  return false;
}

function endsWithDoubleConsonant(word: string): boolean {
  const n = word.length;
  if (n < 2) return false;
  return word[n - 1] === word[n - 2] && isConsonant(word, n - 1);
}

/**
 * *o: stem ends with cvc, where the second c is not W, X, or Y.
 */
function endsWithCvc(word: string): boolean {
  const n = word.length;
  if (n < 3) return false;
  if (!isConsonant(word, n - 1) || isConsonant(word, n - 2) || !isConsonant(word, n - 3)) {
    return false;
  }
  const last = word[n - 1];
  return last !== 'w' && last !== 'x' && last !== 'y';
}

const STEP2_SUFFIXES: ReadonlyArray<readonly [string, string]> = [
  ['ational', 'ate'],
  ['tional', 'tion'],
  ['enci', 'ence'],
  ['anci', 'ance'],
  ['izer', 'ize'],
  ['abli', 'able'],
  ['alli', 'al'],
  ['entli', 'ent'],
  ['eli', 'e'],
  ['ousli', 'ous'],
  ['ization', 'ize'],
  ['ation', 'ate'],
  ['ator', 'ate'],
  ['alism', 'al'],
  ['iveness', 'ive'],
  ['fulness', 'ful'],
  ['ousness', 'ous'],
  ['aliti', 'al'],
  ['iviti', 'ive'],
  ['biliti', 'ble'],
];

const STEP3_SUFFIXES: ReadonlyArray<readonly [string, string]> = [
  ['icate', 'ic'],
  ['ative', ''],
  ['alize', 'al'],
  ['iciti', 'ic'],
  ['ical', 'ic'],
  ['ful', ''],
  ['ness', ''],
];

const STEP4_SUFFIXES: readonly string[] = [
  'al', 'ance', 'ence', 'er', 'ic', 'able', 'ible', 'ant', 'ement',
  'ment', 'ent', 'ion', 'ou', 'ism', 'ate', 'iti', 'ous', 'ive', 'ize',
];

export function porterStem(rawWord: string): string {
  let w = rawWord.toLowerCase();
  if (w.length < 3 || !/^[a-z]+$/.test(w)) return w;

  // Step 1a: Plurals
  if (w.endsWith('sses')) {
    w = w.slice(0, -2);
  } else if (w.endsWith('ies')) {
    w = w.slice(0, -2);
  } else if (!w.endsWith('ss') && w.endsWith('s')) {
    w = w.slice(0, -1);
  }

  // Step 1b: Past tense / gerunds
  let step1bExtra = false;
  if (w.endsWith('eed')) {
    const stem = w.slice(0, -3);
    if (measure(stem) > 0) w = w.slice(0, -1);
  } else if (w.endsWith('ed')) {
    const stem = w.slice(0, -2);
    if (containsVowel(stem)) {
      w = stem;
      step1bExtra = true;
    }
  } else if (w.endsWith('ing')) {
    const stem = w.slice(0, -3);
    if (containsVowel(stem)) {
      w = stem;
      step1bExtra = true;
    }
  }

  if (step1bExtra) {
    if (w.endsWith('at') || w.endsWith('bl') || w.endsWith('iz')) {
      w += 'e';
    } else if (
      endsWithDoubleConsonant(w) &&
      !w.endsWith('l') &&
      !w.endsWith('s') &&
      !w.endsWith('z')
    ) {
      w = w.slice(0, -1);
    } else if (measure(w) === 1 && endsWithCvc(w)) {
      w += 'e';
    }
  }

  // Step 1c: Terminal y -> i
  if (w.endsWith('y')) {
    const stem = w.slice(0, -1);
    if (containsVowel(stem)) w = stem + 'i';
  }

  // Step 2: Double suffixes
  for (const [suffix, replacement] of STEP2_SUFFIXES) {
    if (w.endsWith(suffix)) {
      const stem = w.slice(0, -suffix.length);
      if (measure(stem) > 0) w = stem + replacement;
      break;
    }
  }

  // Step 3: Additional suffixes
  for (const [suffix, replacement] of STEP3_SUFFIXES) {
    if (w.endsWith(suffix)) {
      const stem = w.slice(0, -suffix.length);
      if (measure(stem) > 0) w = stem + replacement;
      break;
    }
  }

  // Step 4: Residual suffixes with m > 1
  for (const suffix of STEP4_SUFFIXES) {
    if (w.endsWith(suffix)) {
      const stem = w.slice(0, -suffix.length);
      if (suffix === 'ion') {
        if (measure(stem) > 1 && (stem.endsWith('s') || stem.endsWith('t'))) {
          w = stem;
        }
      } else if (measure(stem) > 1) {
        w = stem;
      }
      break;
    }
  }

  // Step 5a: Trailing e
  if (w.endsWith('e')) {
    const stem = w.slice(0, -1);
    const m = measure(stem);
    if (m > 1 || (m === 1 && !endsWithCvc(stem))) {
      w = stem;
    }
  }

  // Step 5b: Double l with m > 1
  if (measure(w) > 1 && endsWithDoubleConsonant(w) && w.endsWith('l')) {
    w = w.slice(0, -1);
  }

  return w;
}

/**
 * Tokenize raw text into lowercase alphanumeric words (preserving Malayalam
 * Unicode block characters \u0D00-\u0D7F alongside ASCII letters).
 */
export function tokenize(text: string): string[] {
  if (!text) return [];
  const matches = text.toLowerCase().match(/[a-z\u0d00-\u0d7f][a-z0-9\u0d00-\u0d7f'-]*/g);
  if (!matches) return [];
  return matches
    .map((tok) => tok.replace(/^['-]+|['-]+$/g, ''))
    .filter((tok) => tok.length >= 2 && !/^\d+$/.test(tok));
}

export interface PreprocessOptions {
  removeStopWords?: boolean;
  stem?: boolean;
  includeBigrams?: boolean;
}

/**
 * Full preprocessing pipeline: tokenize -> stop-word filter -> Porter stem -> optional bigrams.
 */
export function preprocessTokens(text: string, options: PreprocessOptions = {}): string[] {
  const { removeStopWords = true, stem = true, includeBigrams = false } = options;
  const rawTokens = tokenize(text);
  const filtered = removeStopWords
    ? rawTokens.filter((tok) => !STOP_WORDS.has(tok))
    : rawTokens;
  const processed = stem ? filtered.map((tok) => porterStem(tok)) : filtered;

  if (!includeBigrams || processed.length < 2) {
    return processed;
  }

  const bigrams: string[] = [];
  for (let i = 0; i < processed.length - 1; i++) {
    bigrams.push(`${processed[i]}_${processed[i + 1]}`);
  }
  return [...processed, ...bigrams];
}

/**
 * Split raw text into clean sentences for summarization and chunking.
 */
// Full stops that do NOT end a sentence: titles and common abbreviations ("Dr. Anitha Nair",
// "Circular No. 14") and initials ("K. K. Safwan"). They are masked before splitting.
const ABBREVIATION_RE = /\b(Dr|Prof|Mr|Mrs|Ms|Fr|Sr|Rev|Adv|Smt|Shri|Sri|St|No|Nos|Vol|Dept|Govt|Ltd|Pvt|Co|Inc|Asst|Assoc|vs)\./g;
const INITIAL_RE = /\b([A-Z])\.(?=\s+[A-Z])/g;
const MASKED_DOT = '\u2024'; // ONE DOT LEADER, restored to "." after splitting

export function splitSentences(text: string): string[] {
  if (!text) return [];
  return text
    .replace(/\r\n/g, '\n')
    .replace(ABBREVIATION_RE, `$1${MASKED_DOT}`)
    .replace(INITIAL_RE, `$1${MASKED_DOT}`)
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.split(MASKED_DOT).join('.').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 12);
}
