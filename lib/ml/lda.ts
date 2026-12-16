/**
 * Latent Dirichlet Allocation (LDA) via Collapsed Gibbs Sampling (from scratch)
 *
 * Implements Griffiths & Steyvers (2004) collapsed Gibbs sampler:
 * - Each document d is a mixture over K latent topics (Dirichlet prior alpha).
 * - Each topic k is a distribution over vocabulary V (Dirichlet prior beta).
 * - For each token (d, i) with word w and current topic z:
 *     1. Decrement counts n_dk[d][z], n_kw[z][w], n_k[z].
 *     2. Sample new topic k with probability proportional to:
 *          (n_dk[d][k] + alpha) * (n_kw[k][w] + beta) / (n_k[k] + V * beta)
 *     3. Increment counts with the newly sampled topic.
 *
 * Deterministic given `seed` via Mulberry32 PRNG.
 */

import { createSeededRng } from './rng';
import { STOP_WORDS, tokenize } from './text';

export interface LdaTopicSummary {
  topicId: number;
  label: string;
  topWords: Array<{ word: string; weight: number }>;
  documentCount: number;
}

export interface LdaResult {
  topics: LdaTopicSummary[];
  docTopics: number[][]; // [docIdx][topicIdx] probability distribution
  dominantTopics: number[];
}

export interface LdaOptions {
  numTopics?: number;
  alpha?: number;
  beta?: number;
  iterations?: number;
  seed?: number;
  topWordsPerTopic?: number;
}

export function runLdaGibbs(
  documents: readonly string[],
  options: LdaOptions = {}
): LdaResult {
  const numDocs = documents.length;
  if (numDocs === 0) {
    return { topics: [], docTopics: [], dominantTopics: [] };
  }

  const K = Math.max(2, Math.min(options.numTopics ?? 4, Math.max(2, numDocs)));
  const alpha = options.alpha ?? 0.25;
  const beta = options.beta ?? 0.05;
  const iterations = options.iterations ?? 65;
  const topWordsPerTopic = options.topWordsPerTopic ?? 7;
  const rng = createSeededRng(options.seed ?? 42);

  // Build clean vocabulary (filter stop words and very short tokens)
  const docTokensRaw = documents.map((doc) =>
    tokenize(doc).filter((w) => !STOP_WORDS.has(w) && w.length >= 3)
  );

  const wordFreq = new Map<string, number>();
  for (const toks of docTokensRaw) {
    for (const w of toks) wordFreq.set(w, (wordFreq.get(w) ?? 0) + 1);
  }

  const vocab = Array.from(wordFreq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 1200)
    .map(([w]) => w);

  const vocabIndex = new Map(vocab.map((w, i) => [w, i]));
  const V = vocab.length;

  if (V === 0) {
    return {
      topics: Array.from({ length: K }, (_, k) => ({
        topicId: k,
        label: `Topic ${k + 1}`,
        topWords: [],
        documentCount: 0,
      })),
      docTopics: documents.map(() => new Array<number>(K).fill(1 / K)),
      dominantTopics: documents.map(() => 0),
    };
  }

  // Convert documents to word-id arrays
  const docWords: number[][] = docTokensRaw.map((toks) => {
    const ids: number[] = [];
    for (const w of toks) {
      const id = vocabIndex.get(w);
      if (id !== undefined) ids.push(id);
    }
    return ids;
  });

  // Count matrices
  const nDk: number[][] = Array.from({ length: numDocs }, () => new Array<number>(K).fill(0));
  const nKw: number[][] = Array.from({ length: K }, () => new Array<number>(V).fill(0));
  const nK = new Array<number>(K).fill(0);

  // Random initial topic assignments
  const z: number[][] = docWords.map((words, d) =>
    words.map((w) => {
      const topic = Math.floor(rng() * K);
      nDk[d][topic] += 1;
      nKw[topic][w] += 1;
      nK[topic] += 1;
      return topic;
    })
  );

  const vBeta = V * beta;
  const probs = new Array<number>(K);

  // Collapsed Gibbs Sampling loop
  for (let iter = 0; iter < iterations; iter++) {
    for (let d = 0; d < numDocs; d++) {
      const words = docWords[d];
      const zDoc = z[d];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const oldTopic = zDoc[i];

        // Exclude current token
        nDk[d][oldTopic] -= 1;
        nKw[oldTopic][w] -= 1;
        nK[oldTopic] -= 1;

        // Compute unnormalized conditional probabilities for each topic
        let sumP = 0;
        for (let k = 0; k < K; k++) {
          const p = (nDk[d][k] + alpha) * ((nKw[k][w] + beta) / (nK[k] + vBeta));
          probs[k] = p;
          sumP += p;
        }

        // Multinomial sample
        let r = rng() * sumP;
        let newTopic = K - 1;
        for (let k = 0; k < K; k++) {
          r -= probs[k];
          if (r <= 0) {
            newTopic = k;
            break;
          }
        }

        zDoc[i] = newTopic;
        nDk[d][newTopic] += 1;
        nKw[newTopic][w] += 1;
        nK[newTopic] += 1;
      }
    }
  }

  // Compute document-topic distributions theta_dk
  const docTopics: number[][] = nDk.map((counts, d) => {
    const denom = docWords[d].length + K * alpha;
    return counts.map((c) => Number(((c + alpha) / denom).toFixed(4)));
  });

  const dominantTopics = docTopics.map((dist) => {
    let best = 0;
    for (let k = 1; k < K; k++) {
      if (dist[k] > dist[best]) best = k;
    }
    return best;
  });

  // Extract top words per topic from phi_kw
  const topics: LdaTopicSummary[] = Array.from({ length: K }, (_, k) => {
    const denom = nK[k] + vBeta;
    const wordScores = vocab.map((word, wIdx) => ({
      word,
      weight: Number(((nKw[k][wIdx] + beta) / denom).toFixed(4)),
    }));
    wordScores.sort((a, b) => b.weight - a.weight || a.word.localeCompare(b.word));
    const topWords = wordScores.slice(0, topWordsPerTopic);
    const label = topWords
      .slice(0, 3)
      .map((tw) => tw.word.charAt(0).toUpperCase() + tw.word.slice(1))
      .join(' / ');
    const documentCount = dominantTopics.filter((t) => t === k).length;

    return {
      topicId: k,
      label: label || `Topic ${k + 1}`,
      topWords,
      documentCount,
    };
  });

  return { topics, docTopics, dominantTopics };
}
