/**
 * VADER-Style Lexicon Sentiment Analyzer for Higher Education Feedback (from scratch)
 *
 * Designed around Appendix D college stakeholder feedback evaluation:
 * - ~150 curated higher-education & general lexicon terms scored in [-3, +3].
 * - 3-word negation window ("not", "never", "no", "lack", "without", "hardly", etc.)
 *   inverting valence by -0.75.
 * - Degree intensifiers & dampeners:
 *     "very" (+25%), "extremely" (+50%), "highly" (+35%), "really" (+25%),
 *     "slightly" (-25%), "somewhat" (-25%), "barely" (-40%).
 * - Contrastive conjunction ("but", "however", "although", "though"):
 *     clauses before "but" weighted 0.5x; clauses after "but" weighted 1.5x.
 * - Compound score normalized to [-1, +1] via s / sqrt(s^2 + 15).
 */

export const SENTIMENT_LEXICON: Readonly<Record<string, number>> = {
  // Strongly positive (+2.5 to +3.0)
  excellent: 3.0,
  outstanding: 3.0,
  exceptional: 3.0,
  exemplary: 2.8,
  brilliant: 2.8,
  superb: 2.8,
  fantastic: 2.8,
  wonderful: 2.7,
  inspiring: 2.6,
  remarkable: 2.6,
  commendable: 2.5,
  impressive: 2.5,
  // Moderately positive (+1.5 to +2.4)
  great: 2.3,
  good: 2.0,
  helpful: 2.1,
  supportive: 2.1,
  informative: 2.0,
  engaging: 2.1,
  effective: 2.0,
  practical: 1.8,
  valuable: 2.1,
  useful: 1.9,
  appreciate: 2.0,
  appreciated: 2.0,
  encouraging: 2.0,
  accessible: 1.7,
  responsive: 1.8,
  dedicated: 2.0,
  knowledgeable: 2.1,
  professional: 1.8,
  interactive: 1.9,
  innovative: 2.1,
  enriching: 2.2,
  beneficial: 2.0,
  well: 1.4,
  organised: 1.6,
  organized: 1.6,
  clean: 1.6,
  modern: 1.6,
  updated: 1.5,
  relevant: 1.7,
  transparent: 1.7,
  fair: 1.5,
  timely: 1.7,
  punctual: 1.6,
  friendly: 1.8,
  approachable: 1.9,
  mentoring: 1.4,
  collaborative: 1.7,
  confident: 1.8,
  improved: 1.8,
  strong: 1.7,
  positive: 2.0,
  satisfied: 1.9,
  happy: 2.1,
  enjoyed: 2.2,
  praised: 2.1,
  success: 2.2,
  successful: 2.2,
  clarity: 1.7,
  clear: 1.6,
  structured: 1.5,
  comprehensive: 1.8,
  thorough: 1.7,
  // Mildly positive (+0.6 to +1.4)
  satisfactory: 1.1,
  adequate: 0.9,
  decent: 1.0,
  fine: 0.8,
  acceptable: 0.8,
  smooth: 1.3,
  comfortable: 1.3,
  reliable: 1.4,
  efficient: 1.6,
  fast: 1.3,
  neat: 1.2,
  active: 1.2,
  progress: 1.4,
  growth: 1.4,
  opportunity: 1.3,
  opportunities: 1.3,
  // Mildly negative (-0.8 to -1.5)
  slow: -1.5,
  crowded: -1.4,
  limited: -1.3,
  delayed: -1.6,
  delay: -1.5,
  delays: -1.6,
  noisy: -1.4,
  rushed: -1.4,
  unclear: -1.6,
  confusing: -1.7,
  confused: -1.5,
  repetitive: -1.3,
  boring: -1.8,
  difficult: -1.1,
  shortage: -1.7,
  concern: -1.2,
  concerns: -1.3,
  issue: -1.1,
  issues: -1.2,
  problem: -1.5,
  problems: -1.6,
  upgrade: -0.6,
  upgrades: -0.6,
  // Moderately negative (-1.6 to -2.4)
  poor: -2.4,
  weak: -2.0,
  outdated: -2.1,
  obsolete: -2.2,
  inadequate: -2.3,
  insufficient: -2.1,
  unsatisfactory: -2.3,
  dissatisfied: -2.3,
  disappointing: -2.3,
  disappointed: -2.2,
  unhelpful: -2.2,
  unresponsive: -2.2,
  unorganised: -2.0,
  unorganized: -2.0,
  disorganized: -2.0,
  broken: -2.4,
  faulty: -2.2,
  damaged: -2.1,
  dirty: -2.2,
  unhygienic: -2.5,
  overcrowded: -2.0,
  inconsistent: -1.7,
  unfair: -2.3,
  biased: -2.3,
  neglected: -2.2,
  missing: -1.7,
  lacking: -1.9,
  lack: -1.7,
  lacks: -1.8,
  unstable: -1.9,
  unreliable: -2.1,
  frustrating: -2.3,
  frustrated: -2.2,
  stressed: -1.6,
  exhausting: -1.6,
  inconvenient: -1.8,
  irrelevant: -2.0,
  understaffed: -1.9,
  // Strongly negative (-2.5 to -3.0)
  terrible: -3.0,
  horrible: -3.0,
  worst: -3.0,
  awful: -2.9,
  pathetic: -2.8,
  unacceptable: -2.8,
  abysmal: -2.9,
  failed: -2.5,
  failure: -2.5,
  bad: -2.2,
  worse: -2.4,
  hostile: -2.6,
  rude: -2.5,
  negligent: -2.6,
};

const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'none', 'neither', 'nor', 'hardly', 'scarcely', 'barely',
  'without', 'cannot', "can't", 'cant', "don't", 'dont', "doesn't", 'doesnt',
  "didn't", 'didnt', "isn't", 'isnt', "wasn't", 'wasnt', "aren't", 'arent',
  "weren't", 'werent', "won't", 'wont', "wouldn't", 'wouldnt', 'nothing',
]);

const INTENSIFIER_MULTIPLIERS: Readonly<Record<string, number>> = {
  extremely: 1.5,
  exceptionally: 1.5,
  incredibly: 1.45,
  highly: 1.35,
  very: 1.25,
  really: 1.25,
  truly: 1.25,
  quite: 1.15,
  significantly: 1.3,
  slightly: 0.75,
  somewhat: 0.75,
  moderately: 0.8,
  mildly: 0.75,
  marginally: 0.7,
  barely: 0.6,
};

const CONTRAST_WORDS = new Set(['but', 'however', 'although', 'though', 'yet']);

export interface SentimentAnalysisResult {
  compound: number; // -1..+1
  rawScore: number;
  label: 'positive' | 'neutral' | 'negative';
  positiveHits: string[];
  negativeHits: string[];
}

export function analyzeSentiment(text: string): SentimentAnalysisResult {
  if (!text || !text.trim()) {
    return { compound: 0, rawScore: 0, label: 'neutral', positiveHits: [], negativeHits: [] };
  }

  const sentences = text
    .replace(/\r\n/g, '\n')
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let totalScore = 0;
  const positiveHits: string[] = [];
  const negativeHits: string[] = [];

  for (const sentence of sentences) {
    const words = sentence
      .toLowerCase()
      .match(/[a-z']+/g) || [];
    if (words.length === 0) continue;

    // Locate contrastive conjunction ("but", "however", etc.)
    const contrastIdx = words.findIndex((w) => CONTRAST_WORDS.has(w));

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const baseValence = SENTIMENT_LEXICON[w];
      if (baseValence === undefined) continue;

      let valence = baseValence;

      // Apply intensifier/dampener from preceding 1-2 words
      for (let lookback = 1; lookback <= 2 && i - lookback >= 0; lookback++) {
        const mult = INTENSIFIER_MULTIPLIERS[words[i - lookback]];
        if (mult !== undefined) {
          valence *= mult;
          break;
        }
      }

      // Apply 3-word negation window
      let negated = false;
      for (let lookback = 1; lookback <= 3 && i - lookback >= 0; lookback++) {
        if (NEGATION_WORDS.has(words[i - lookback])) {
          negated = true;
          break;
        }
      }
      if (negated) {
        valence *= -0.75;
      }

      // Apply "but" clause weighting (before = 0.5x, after = 1.5x)
      if (contrastIdx !== -1) {
        if (i < contrastIdx) valence *= 0.5;
        else if (i > contrastIdx) valence *= 1.5;
      }

      totalScore += valence;
      if (valence > 0.1) positiveHits.push(negated ? `not ${w}` : w);
      else if (valence < -0.1) negativeHits.push(negated ? `not ${w}` : w);
    }
  }

  // VADER normalization: compound in [-1, +1]
  const compound = Number((totalScore / Math.sqrt(totalScore * totalScore + 15)).toFixed(4));
  const label: SentimentAnalysisResult['label'] =
    compound >= 0.05 ? 'positive' : compound <= -0.05 ? 'negative' : 'neutral';

  return {
    compound,
    rawScore: Number(totalScore.toFixed(3)),
    label,
    positiveHits: Array.from(new Set(positiveHits)).slice(0, 8),
    negativeHits: Array.from(new Set(negativeHits)).slice(0, 8),
  };
}
